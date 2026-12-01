import { createHash, randomBytes } from "node:crypto";
import type { Request, Response, RequestHandler } from "express";
import { env } from "../config/env.js";

const BROWSER_COOKIE = "ratnavyaAuthBrowser";
const BROWSER_TTL_MS = 60 * 60_000;

export const storefrontMutation: RequestHandler = (req, res, next) => {
  const origin = req.get("origin");
  const trusted = [new URL(env.FRONTEND_URL).origin, new URL(env.APP_URL).origin];
  if (req.get("sec-fetch-site") === "cross-site" || (origin && !trusted.includes(origin))) {
    res.status(403).json({ _status: false, _message: "Request origin was not accepted" });
    return;
  }
  next();
};

export function authBrowserKey(req: Request, res?: Response): string | undefined {
  const cookie = req.cookies?.[BROWSER_COOKIE];
  if (!res && !(typeof cookie === "string" && /^[\w-]{43}$/.test(cookie))) return;
  const nonce = typeof cookie === "string" && /^[\w-]{43}$/.test(cookie)
    ? cookie
    : randomBytes(32).toString("base64url");
  res?.cookie(BROWSER_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: BROWSER_TTL_MS,
  });
  return createHash("sha256").update(nonce).digest("hex");
}

export function internalReturnPath(input: unknown, fallback = "/profile"): string {
  if (typeof input !== "string" || input.length > 2048 || !input.startsWith("/") ||
      input.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(input)) return fallback;
  const url = new URL(input, "https://ratnavya.in");
  if (url.origin !== "https://ratnavya.in" ||
      /^\/(?:api|auth|login|signup)(?:\/|$)/.test(url.pathname)) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
