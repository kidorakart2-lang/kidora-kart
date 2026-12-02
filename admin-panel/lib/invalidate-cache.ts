import { api } from "./api";
import { toast } from "@/hooks/use-toast";

export interface InvalidateResult {
  success: boolean;
  revalidated: string[];
  error?: string;
}

/** The authenticated API forwards the request with a server-only secret. */
export async function invalidateCache(tags: string[]): Promise<InvalidateResult> {
  if (!tags.length) return { success: true, revalidated: [] };
  try {
    return await api.post<InvalidateResult>("/api/admin/cache/revalidate", { tags });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Storefront refresh failed";
    console.error("[invalidateCache]", message);
    toast({ title: "Saved, but storefront refresh failed", description: "Check the API and web REVALIDATE_SECRET settings, then use Refresh storefront in Home Page.", variant: "destructive" });
    return { success: false, revalidated: [], error: message };
  }
}
export default invalidateCache;
