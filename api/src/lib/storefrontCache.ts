import { env } from "../config/env.js";
import { logger } from "./logger.js";
import StorefrontRevision from "../models/storefrontRevision.js";

/** Only the API server sends the revalidation credential to the storefront. */
export async function invalidateStorefront(tags: string[]) {
  if (!env.REVALIDATE_SECRET) {
    logger.error("Storefront refresh skipped: configure REVALIDATE_SECRET on the API and web service");
    return { success: false, revalidated: [] as string[], error: "Storefront refresh is not configured" };
  }
  try {
    const response = await fetch(`${env.FRONTEND_URL.replace(/\/+$/, "")}/api/revalidate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.REVALIDATE_SECRET}` },
      body: JSON.stringify({ tags: [...new Set(tags)] }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json() as { success?: boolean; revalidated?: string[] };
    if (!response.ok || !body.success) throw new Error(`Storefront refresh returned HTTP ${response.status}`);
    await StorefrontRevision.updateOne({ _id: "storefront" }, {
      $inc: { version: 1 }, $set: { updatedAt: new Date() },
    }, { upsert: true });
    return { success: true, revalidated: body.revalidated ?? [] };
  } catch (error) {
    logger.error({ err: error }, "Storefront cache refresh failed");
    return { success: false, revalidated: [] as string[], error: "Saved, but storefront refresh failed. Retry refresh from the admin panel." };
  }
}
