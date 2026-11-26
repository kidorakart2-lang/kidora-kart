interface SitemapProduct {
  slug: string;
  updatedAt?: string;
}

interface SitemapSubSubCategory {
  slug: string;
  status?: boolean;
  deletedAt?: string | null;
  updatedAt?: string;
}

interface SitemapSubCategory {
  slug: string;
  status?: boolean;
  deletedAt?: string | null;
  updatedAt?: string;
  subSubCategories?: SitemapSubSubCategory[];
}

interface SitemapCategory {
  slug: string;
  status?: boolean;
  deletedAt?: string | null;
  updatedAt?: string;
  subCategories?: SitemapSubCategory[];
}

import { siteConfig } from "@/lib/utils";
import { serverFetch } from "@/lib/server-fetch";
import { cacheLife, cacheTag } from "next/cache";
import { TAG_PRODUCTS, TAG_NAVIGATION } from "@/lib/revalidation-tags";

// ponytail: ?minimal=true keeps the sitemap payload to { slug, updatedAt } only
async function getProductsForSitemap(): Promise<SitemapProduct[]> {
  "use cache";
  cacheLife("search");
  cacheTag(TAG_PRODUCTS);

  try {
    const res = await serverFetch("/api/website/product/all?minimal=true", { timeout: 5000 });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?._data) ? (data._data as SitemapProduct[]) : [];
  } catch {
    return [];
  }
}

async function getCategoriesForSitemap(): Promise<SitemapCategory[]> {
  "use cache";
  cacheLife("navigation");
  cacheTag(TAG_NAVIGATION);

  try {
    const res = await serverFetch("/api/website/nav?minimal=true", { timeout: 5000 });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?._data) ? (data._data as SitemapCategory[]) : [];
  } catch {
    return [];
  }
}

export default async function sitemap() {
  // siteConfig.url never has a trailing slash — join with "/" explicitly.
  const baseUrl = siteConfig.url.replace(/\/+$/, "");
  const join = (path: string) => (path ? `${baseUrl}/${path}` : baseUrl);

  let products: { url: string; lastModified: Date; changeFrequency: string; priority: number }[] = [];
  try {
    const data = await getProductsForSitemap();
    products =
      data?.map((product: SitemapProduct) => ({
        url: join(`product-details/${product.slug}`),
        lastModified: product.updatedAt ? new Date(product.updatedAt) : new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })) || [];
  } catch (error) {
    console.error("[sitemap] Failed to fetch products:", error);
  }

  const staticRouteConfigs: { path: string; priority: number; changeFreq?: string }[] = [
    { path: "", priority: 1, changeFreq: "daily" },
    { path: "contact-us", priority: 0.7 },
    { path: "faq", priority: 0.6 },
    { path: "category/shop-by-category", priority: 0.8 },
    { path: "our-policy", priority: 0.5 },
    { path: "terms-and-condition", priority: 0.8 },
  ];

  const staticRoutes = staticRouteConfigs.map((route) => ({
    url: join(route.path),
    lastModified: new Date(),
    changeFrequency: (route.changeFreq || "monthly") as "daily" | "weekly" | "monthly",
    priority: route.priority,
  }));

  let categoryUrls: { url: string; lastModified: Date; changeFrequency: string; priority: number }[] = [];
  try {
    const categories = await getCategoriesForSitemap();
    if (!categories) {
      throw new Error("Failed to fetch navigation data");
    }

    const urls: { url: string; lastModified: Date; changeFrequency: string; priority: number }[] = [];

    const urlPrefix = (slug: string) => {
      if (slug === "home") return "";
      else if (slug === "track-your-order") return "order-track";
      else if (slug === "contact-us") return "contact-us";
      return "category/" + slug;
    };

    const isProductCategory = (slug: string) => {
      const nonProductSlugs = [
        "home",
        "track-your-order",
        "contact-us",
        "new-arrivals",
        "gift-items",
        "gift-items",
      ];
      return !nonProductSlugs.includes(slug);
    };

    categories.forEach((category: SitemapCategory) => {
      if (!category.status || category.deletedAt) return;

      const categorySlug = category.slug;
      const isProduct = isProductCategory(categorySlug);

      urls.push({
        url: join(urlPrefix(categorySlug)),
        lastModified: new Date(category.updatedAt || ""),
        changeFrequency: "weekly",
        priority: categorySlug === "home" ? 1.0 : 0.8,
      });

      if (
        isProduct &&
        category.subCategories &&
        category.subCategories.length > 0
      ) {
        category.subCategories.forEach((subCategory: SitemapSubCategory) => {
          if (!subCategory.status || subCategory.deletedAt) return;

          urls.push({
            url: join(`category/${categorySlug}/${subCategory.slug}`),
            lastModified: new Date(subCategory.updatedAt || ""),
            changeFrequency: "weekly",
            priority: 0.8,
          });

          if (
            subCategory.subSubCategories &&
            subCategory.subSubCategories.length > 0
          ) {
            subCategory.subSubCategories.forEach((subSubCategory: SitemapSubSubCategory) => {
              if (!subSubCategory.status || subSubCategory.deletedAt) return;

              urls.push({
                url: join(`category/${categorySlug}/${subCategory.slug}/${subSubCategory.slug}`),
                lastModified: new Date(subSubCategory.updatedAt || ""),
                changeFrequency: "weekly",
                priority: 0.8,
              });
            });
          }
        });
      }
    });
    categoryUrls = urls;
  } catch (error) {
    console.error("[sitemap] Failed to fetch categories:", error);
  }

  return [...new Map([...staticRoutes, ...products, ...categoryUrls]
    .filter(({ url }) => !url.endsWith("/order-track"))
    .map((entry) => [entry.url, {
      ...entry,
      lastModified: Number.isNaN(entry.lastModified.getTime()) ? undefined : entry.lastModified,
    }])).values()];
}
