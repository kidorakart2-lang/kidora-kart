import type { ProductData } from "@/types";
import {
  fetchCategoryProducts,
  fetchProducts,
  fetchProductsBySearch,
  getNavCategories,
} from "@/lib/home-data";
import ProductSlider from "./ProductSlider";
import ProductGridView from "./ProductGridView";

export type ProductLayout = "slider" | "grid";
export type ProductSource =
  | "category"
  | "subcategory"
  | "new-arrivals"
  | "best-sellers"
  | "trending-products"
  | "featured"
  | "search";

export interface ProductSectionProps {
  heading?: string;
  eyebrow?: string;
  layout?: ProductLayout;
  source?: ProductSource;
  /** Top-level category or `parent/sub` subcategory path. */
  categorySlug?: string;
  /** Comma separated terms, used by the `search` source. */
  searchTerms?: string;
  limit?: number;
  viewAllHref?: string;
}

const CATALOG_SOURCES: Record<string, string> = {
  "new-arrivals": "new-arrivals",
  "best-sellers": "best-sellers",
  "trending-products": "trending-products",
  featured: "new-arrivals",
};

/**
 * A picked subcategory only gives its own slug. Find the parent category slug so
 * the products endpoint gets the full `parent/sub` path.
 */
async function withParentPath(slug: string): Promise<string> {
  if (slug.includes("/")) return slug;
  const categories = await getNavCategories();
  const parent = categories.find((cat) =>
    (cat.subCategories ?? []).some((sub) => sub?.slug === slug),
  );
  return parent?.slug ? `${parent.slug}/${slug}` : slug;
}

/** Interleave results so one big category cannot fill the whole grid. */
function interleave(resultSets: ProductData[][], rows: number): ProductData[] {
  const seen = new Set<string>();
  const products: ProductData[] = [];
  for (let index = 0; index < rows; index += 1) {
    for (const set of resultSets) {
      const product = set?.[index];
      if (product?._id && !seen.has(product._id)) {
        seen.add(product._id);
        products.push(product);
      }
    }
  }
  return products;
}

/**
 * Product section. Fetches products from a catalog source, a category, a
 * subcategory or search terms, then shows them in a slider or a grid.
 */
export default async function ProductSection({
  heading,
  eyebrow,
  layout = "slider",
  source = "new-arrivals",
  categorySlug,
  searchTerms,
  limit = 12,
  viewAllHref,
}: ProductSectionProps) {
  const count = Math.min(16, Math.max(1, Number(limit) || 12));
  const slug = categorySlug?.trim();

  let products: ProductData[] = [];

  if (source === "search") {
    const terms = (searchTerms ?? "earrings,necklace,bracelet")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean);
    if (terms.length === 0) return null;
    const sets = await Promise.all(terms.map((term) => fetchProductsBySearch(term)));
    products = interleave(sets, 8).slice(0, count);
  } else if (source === "category" || source === "subcategory") {
    if (slug) products = await fetchCategoryProducts(source === "subcategory" ? await withParentPath(slug) : slug, count);
  } else {
    products = await fetchProducts(CATALOG_SOURCES[source] ?? "new-arrivals", count);
  }

  if (!products.length) return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading || "Collection"}</h2>
        <p className="mt-4 text-sm text-muted-foreground">New pieces are coming to this collection. Explore our other collections in the meantime.</p>
      </div>
    </section>
  );

  const viewAll = viewAllHref ?? (slug ? `/category/${slug}` : "/category/shop-by-category");

  if (layout === "slider") {
    return (
      <ProductSlider
        data={products}
        heading={heading ?? ""}
        eyebrow={eyebrow}
        href={viewAll}
        limit={count}
      />
    );
  }

  return (
    <ProductGridView
      data={products}
      heading={heading}
      eyebrow={eyebrow}
      href={viewAll}
      limit={count}
    />
  );
}
