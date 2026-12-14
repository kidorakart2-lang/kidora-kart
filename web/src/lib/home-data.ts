/**
 * Server-only data fetching helpers for the home page.
 *
 * Extracted into this file so they stay server-only even when imported
 * by components that are dynamically loaded (and thus treated as Client
 * Component boundaries by Next.js).
 *
 * All functions use `"use cache"` for tag-based revalidation.
 */

import { cacheLife, cacheTag } from "next/cache";
import { bannerCacheSeconds } from "@banner";
import {
  TAG_PRODUCTS,
  TAG_HOMEPAGE,
  TAG_TESTIMONIALS,
  TAG_NAVIGATION,
} from "@/lib/revalidation-tags";
import { serverFetch } from "@/lib/server-fetch";
import type { BannerItem, ProductData } from "@/types";

// ── Navigation ─────────────────────────────────────────────────────────

export async function getNavCategories(): Promise<import("@/types").CategoryData[]> {
  "use cache";
  cacheLife("navigation");
  cacheTag(TAG_NAVIGATION);

  try {
    const res = await serverFetch("/api/website/nav", { timeout: 5000 });
    if (!res.ok) return [];
    const data = await res.json();
    return data._data ?? [];
  } catch {
    return [];
  }
}

// ── Types ──────────────────────────────────────────────────────────────

export interface HomeSection {
  _id: string;
  type: string;
  config: Record<string, unknown>;
  order: number;
}

// ── Home page sections ─────────────────────────────────────────────────

export async function getHomeSections(): Promise<HomeSection[]> {
  "use cache";
  cacheLife("homepage");
  cacheTag(TAG_HOMEPAGE);

  const res = await serverFetch("/api/website/home-page", { timeout: 8000 });
  if (!res.ok) throw new Error("The homepage configuration could not be loaded");
  const data = await res.json();
  if (data._status !== true || !Array.isArray(data._data?.sections)) {
    throw new Error("Invalid homepage configuration response");
  }
  return data._data.sections as HomeSection[];
}

// ── Banners ────────────────────────────────────────────────────────────

export async function getWebsiteBanners(): Promise<BannerItem[]> {
  "use cache";
  cacheLife({ stale: bannerCacheSeconds, revalidate: bannerCacheSeconds, expire: 300 });
  cacheTag(TAG_HOMEPAGE);

  try {
    const res = await serverFetch("/api/website/banner", { timeout: 5000 });
    const data = await res.json();
    return (data._data as BannerItem[]) ?? [];
  } catch {
    return [];
  }
}

// ── Products ───────────────────────────────────────────────────────────

export async function fetchProducts(
  source: string,
  limit: number,
): Promise<ProductData[]> {
  "use cache";
  cacheLife("products");
  cacheTag(TAG_PRODUCTS);

  try {
    const res = await serverFetch(`/api/website/product/${source}?limit=${limit}`, { timeout: 5000 });
    if (!res.ok) return [];
    const data = await res.json();
    return data._data ?? [];
  } catch {
    return [];
  }
}

/**
 * Products of a category, newest first. Takes a top-level slug (`necklace`) or a
 * subcategory path (`necklace/daily-wear-necklace`).
 */
export async function fetchCategoryProducts(
  categorySlug: string,
  limit = 12,
): Promise<ProductData[]> {
  "use cache";
  cacheLife("products");
  cacheTag(TAG_PRODUCTS);

  try {
    const [category, sub] = categorySlug.split("/").filter(Boolean);
    const path = [category, sub ?? "all"].map((part) => encodeURIComponent(part)).join("/");
    const res = await serverFetch(
      `/api/website/product/get-by-category/${path}?limit=${limit}`,
      { method: "POST", body: "{}", headers: { "Content-Type": "application/json" }, timeout: 5000 },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data._data ?? [];
  } catch {
    return [];
  }
}

export async function fetchProductsBySearch(
  term: string,
): Promise<ProductData[]> {
  "use cache";
  cacheLife("search");
  cacheTag(TAG_PRODUCTS);

  try {
    const res = await serverFetch(
      `/api/website/product/get-by-search?search=${encodeURIComponent(term)}&limit=8`,
      { timeout: 5000 },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data._data ?? [];
  } catch {
    return [];
  }
}

// ── Testimonials ───────────────────────────────────────────────────────

export interface TestimonialItem {
  id?: string;
  image?: string;
  title?: string;
  description?: string;
  rating?: number;
}

export async function fetchTestimonials(): Promise<TestimonialItem[]> {
  "use cache";
  cacheLife("testimonials");
  cacheTag(TAG_TESTIMONIALS, TAG_HOMEPAGE);

  try {
    const res = await serverFetch("/api/website/testimonial", { timeout: 5000 });
    const data = await res.json();
    return Array.isArray(data._data) ? data._data : [];
  } catch {
    return [];
  }
}
