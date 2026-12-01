"use client";

import { useQuery } from "@tanstack/react-query";
import type { ProductData } from "@/types";

/**
 * Query key factory for related product queries.
 */
export const relatedProductKeys = {
  all: ["related-products"] as const,
  byCategories: (subCategory: string[]) =>
    ["related-products", ...subCategory.slice().sort()] as const,
};

/**
 * Fetch related products by subcategory.
 */
export function useRelatedProducts(subCategory: string[]) {
  const sc = [...new Set(subCategory.filter(Boolean))];

  return useQuery({
    queryKey: relatedProductKeys.byCategories(sc),
    queryFn: async () => {
      const res = await fetch("/api/website/product/get-related-products?" +
          new URLSearchParams({
            subCategoryIds: sc.join(","),
          }),
      );
      const data = await res.json();
      return (data._data ?? []) as ProductData[];
    },
    enabled: sc.length > 0,
    staleTime: 5 * 60 * 1000, // 5 min
  });
}
