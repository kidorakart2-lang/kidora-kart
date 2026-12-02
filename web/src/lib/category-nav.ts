import type { CategoryData } from "@/types";

/**
 * Builds a category page href from the redux navigation data.
 *
 * If `preferred` is provided (e.g. a tab key like "action-figures"), it tries to
 * match a category or sub-category by slug/name before falling back to the
 * first available category+sub-category. This replaces the old generic
 * `/category/shop-by-category` links with real, crawlable category pages.
 */
export function getCategoryHref(
  categories: CategoryData[] | undefined,
  preferred?: string,
): string {
  const list = categories ?? [];
  const allProducts = "/category/shop-by-category";
  if (list.length === 0) return allProducts;

  if (preferred) {
    const term = preferred.toLowerCase();
    const normalize = (value: string) => value.toLowerCase().replace(/-/g, " ").replace(/s\b/g, "").trim();
    const normalizedTerm = normalize(term);
    const matches = (value?: string) => Boolean(value && (
      normalize(value) === normalizedTerm || normalize(value).split(/\s+/).includes(normalizedTerm)
    ));
    for (const cat of list) {
      if (
        cat.slug?.toLowerCase() === term ||
        cat.name?.toLowerCase() === term || matches(cat.name) || matches(cat.slug)
      ) {
        return `/category/${cat.slug}`;
      }
      const sub = (cat.subCategories ?? []).find(
        (s) =>
          s.slug?.toLowerCase() === term || s.name?.toLowerCase() === term || matches(s.name) || matches(s.slug),
      );
      if (sub) return `/category/${cat.slug}/${sub.slug}`;
    }
    return `${allProducts}?q=${encodeURIComponent(preferred)}`;
  }

  return allProducts;
}
