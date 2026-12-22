"use client";

import { useQuery } from "@tanstack/react-query";
import { getAuthToken, clearAuthCookies } from "@/lib/cookies";
import type { ProductData } from "@/types";

/**
 * Query key factory for cart queries.
 */
export const cartKeys = {
  all: ["cart"] as const,
  view: () => ["cart", "view"] as const,
};

export interface CartViewResponse {
  items: Array<{
    _id: string;
    product: ProductData;
    quantity: number;
    color: { _id: string; name: string; code: string };
  }>;
  totalPrice: number;
  totalItems: number;
}

/**
 * Fetch the server-side cart view.
 * Caches for 30 seconds, auto-refetches on window focus.
 * Only enabled when a valid auth token exists.
 */
export function useCartView(initialData?: CartViewResponse) {
  const token = getAuthToken();

  return useQuery({
    queryKey: cartKeys.view(),
    queryFn: async () => {
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(
        `/api/website/cart/view`,
        { headers, credentials: "include", signal: AbortSignal.timeout(15_000) },
      );
      if (res.status === 401) {
        clearAuthCookies();
        return null;
      }
      const data = await res.json();
      if (!res.ok || !data._status || !data._data) throw new Error(data._message || "Could not load your cart. Please retry.");
      return data._data as CartViewResponse;
    },
    staleTime: 30 * 1000,
    enabled: !!token,
    initialData: token ? initialData : undefined,
    initialDataUpdatedAt: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
}
