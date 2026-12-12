import { fetchCategoryProducts } from "@/lib/home-data";
import ProductRail from "./ProductRail";
import type { ProductData } from "@/types";

/**
 * One product rail for a top-level category. Products come from the category
 * itself, not a text search, so a rail never shows a neighbour's products.
 */
export default async function CategoryProductRail({
  name,
  slug,
  limit = 12,
}: {
  /** Category name shown as the rail heading. */
  name: string;
  /** Category slug used for the products and the "View all" link. */
  slug: string;
  limit?: number;
}) {
  const products = ((await fetchCategoryProducts(slug, limit)) as ProductData[]) ?? [];
  const unique = Array.from(new Map(products.filter(Boolean).map((p) => [p._id, p])).values());
  if (!unique.length) return null;

  return <ProductRail data={unique} heading={name} href={`/category/${slug}`} />;
}
