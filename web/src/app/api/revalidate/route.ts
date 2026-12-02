import { revalidateTag, revalidatePath } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import type { RevalidateRequest, RevalidateResponse } from "@/lib/revalidation-tags";
import { serverFetch } from "@/lib/server-fetch";

// ── Version stamp for React Query client cache invalidation ──────────
//
// The admin panel calls POST /api/revalidate with tags whenever it
// performs a CRUD operation.  Each POST increments this counter.
// The GET handler returns the current version, which the client-side
// CacheInvalidationProvider polls to know when to invalidate React Query
// caches so stale client data is refetched.
//
// For multi-instance deployments this would need to be shared (Redis), but
// for a single-instance setup an in-memory counter is sufficient.

let cacheVersion = 0;
let versionUpdatedAt = new Date().toISOString();

interface VersionResponse {
  version: number;
  updatedAt: string;
}

// ── Tag → cacheLife profile mapping ────────────────────────────────
//
// Admin changes expire tagged data immediately on the next request.

const AUTH_TOKEN = process.env.REVALIDATE_SECRET ?? "";

if (!AUTH_TOKEN && process.env.NODE_ENV === "production") {
  console.warn(
    "[revalidate] REVALIDATE_SECRET is not set!  The endpoint will reject all requests.",
  );
}

// ── Helpers ─────────────────────────────────────────────────────────

function unauthorized(message = "Unauthorized"): NextResponse<RevalidateResponse> {
  return NextResponse.json(
    { success: false, revalidated: [], error: message },
    { status: 401 },
  );
}

function badRequest(error: string): NextResponse<RevalidateResponse> {
  return NextResponse.json(
    { success: false, revalidated: [], error },
    { status: 400 },
  );
}

function serverError(error: string): NextResponse<RevalidateResponse> {
  return NextResponse.json(
    { success: false, revalidated: [], error },
    { status: 500 },
  );
}

// ── GET handler — returns current cache version stamp ───────────────
// Lightweight — no auth required.  Used by the client-side
// CacheInvalidationProvider to detect when the admin panel has made
// changes and invalidate React Query caches.

export async function GET(): Promise<NextResponse<VersionResponse>> {
  try {
    const response = await serverFetch("/api/website/cache-version", { cache: "no-store" });
    if (!response.ok) throw new Error("Cache revision unavailable");
    return NextResponse.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ version: cacheVersion, updatedAt: versionUpdatedAt }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}

// ── POST handler ────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  // 1. Authenticate ---------------------------------------------------
  const authHeader = request.headers.get("Authorization");

  if (!authHeader) {
    return unauthorized("Missing Authorization header");
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token) {
    return unauthorized("Invalid Authorization format. Use: Bearer <secret>");
  }

  if (!AUTH_TOKEN) {
    return serverError("REVALIDATE_SECRET is not configured on the server");
  }

  // Timing-safe comparison prevents timing attacks
  if (token.length !== AUTH_TOKEN.length || !timingSafeEqual(token, AUTH_TOKEN)) {
    return unauthorized("Invalid token");
  }

  // 2. Parse body -----------------------------------------------------
  let body: RevalidateRequest;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (!body || !Array.isArray(body.tags)) {
    return badRequest('Body must contain a "tags" array');
  }

  if (body.tags.length === 0) {
    return badRequest('"tags" array must not be empty');
  }

  // 3. Deduplicate ----------------------------------------------------
  const uniqueTags = [...new Set(body.tags)];

  // Validate each tag is a non-empty string
  for (const tag of uniqueTags) {
    if (typeof tag !== "string" || tag.trim().length === 0) {
      return badRequest('Each tag must be a non-empty string');
    }
  }

  // 4. Revalidate -----------------------------------------------------
  const revalidated: string[] = [];
  const errors: string[] = [];

  for (const tag of uniqueTags) {
    try {
      revalidateTag(tag, { expire: 0 });
      revalidated.push(tag);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`Failed to revalidate tag "${tag}": ${message}`);
    }
  }

  // 5. Bump version stamp for React Query client cache invalidation ---
  if (uniqueTags.includes("homepage")) revalidatePath("/");
  cacheVersion++;
  versionUpdatedAt = new Date().toISOString();

  // 6. Logging --------------------------------------------------------
  if (process.env.NODE_ENV === "development") {
    console.log(
      `[revalidate] Revalidated:\n${revalidated.map((t) => `  ${t}`).join("\n")}`,
    );
    if (errors.length > 0) {
      console.error(`[revalidate] Errors:\n${errors.map((e) => `  ${e}`).join("\n")}`);
    }
  }

  // 7. Response -------------------------------------------------------
  if (errors.length > 0 && revalidated.length === 0) {
    return serverError("All revalidation attempts failed");
  }

  return NextResponse.json({
    success: errors.length === 0,
    revalidated,
    cacheVersion,
    ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
  });
}

// ── Timing-safe string comparison ───────────────────────────────────
// Prevents attackers from guessing the secret character-by-character
// by measuring response time.

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
