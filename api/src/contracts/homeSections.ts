/** Normalize saved layouts in memory so editing and rendering use the same fields. */
export function normalizeHomeSection(
  type: string,
  config: Record<string, unknown> = {},
): { type: string; config: Record<string, unknown> } {
  switch (type) {
    case "banner":
      return {
        type: "banner-section",
        config: { ...config, mode: config.mode ?? config.bannerMode ?? "slider" },
      };
    case "promo-banner":
      return {
        type: "banner-section",
        config: {
          ...config,
          mode: "single",
          selectedBannerIds: config.selectedBannerIds ?? (config.selectedBannerId ? [config.selectedBannerId] : []),
          image: config.image ?? config.bannerImage,
        },
      };
    case "round-categories":
    case "shop-by-category":
      return {
        type: "category-section",
        config: {
          ...config,
          layout: config.layout ?? "slider",
          style: config.style ?? "medallion",
          source: config.source ?? "catalog",
        },
      };
    case "square-categories":
      return {
        type: "category-section",
        config: {
          ...config,
          layout: config.layout ?? "slider",
          style: config.style ?? "tile",
          source: config.source ?? "catalog",
        },
      };
    case "category-grid":
      return normalizeHomeSection("category-section", {
        ...config,
        layout: config.layout ?? "grid",
        style: config.style ?? "card",
        source: "custom",
      });
    case "category-section":
      return {
        type,
        config: {
          ...config,
          categoryItems: config.categoryItems ?? config.picked ?? [],
          picked: config.categoryItems ?? config.picked ?? [],
        },
      };
    case "product-slider":
    case "product-grid":
      return normalizeHomeSection("product-section", {
        ...config,
        layout: config.layout ?? (type === "product-grid" ? "grid" : "slider"),
        source: config.source ?? config.productSource ?? "new-arrivals",
      });
    case "product-section":
      return {
        type,
        config: {
          ...config,
          source: config.source === "featured" ? "new-arrivals" : config.source ?? "new-arrivals",
        },
      };
    case "products-tab":
      return {
        type: "product-section",
        config: {
          ...config,
          layout: config.layout ?? "grid",
          source: config.searchTerms ? "search" : "new-arrivals",
        },
      };
    case "reels":
      return { type: "reels-section", config };
    default:
      return { type, config };
  }
}
