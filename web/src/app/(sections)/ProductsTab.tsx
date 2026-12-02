import Link from "next/link";
import ProductCard from "@/components/comman/ProductCard";
import type { ProductData } from "@/types";
import { getProducts } from "@/lib/get-products";
import { getCategoryHref } from "@/lib/category-nav";
import { getNavCategories } from "@/lib/home-data";

const DEFAULT_CATEGORIES = [
  { value: "earrings", label: "Earrings" },
  { value: "necklaces", label: "Necklaces" },
  { value: "bangles", label: "Bangles" },
  { value: "chains", label: "Chains" },
  { value: "pendants", label: "Pendants" },
  { value: "rings", label: "Rings" },
];

export default async function ProductsTab({
  heading = "Shop by Style",
  searchTerms,
}: {
  heading?: string;
  searchTerms?: string[];
}) {
  const terms = searchTerms?.length ? searchTerms : DEFAULT_CATEGORIES.map(({ value }) => value);
  const [categories, resultSets] = await Promise.all([
    getNavCategories(),
    Promise.all(terms.map((term) => getProducts(term.trim().replace(/s$/i, "")))),
  ]);

  // Interleave category results so one large category cannot push every other
  // style below the fold. Product IDs are deduplicated across search terms.
  const seen = new Set<string>();
  const products: ProductData[] = [];
  for (let index = 0; index < 8; index += 1) {
    for (const resultSet of resultSets) {
      const product = resultSet?.[index] as ProductData | undefined;
      if (product?._id && !seen.has(product._id)) {
        seen.add(product._id);
        products.push(product);
      }
    }
  }

  if (products.length === 0) return null;

  const categoryLinks = terms.map((term) => {
    const normalized = term.toLowerCase().trim();
    const item = DEFAULT_CATEGORIES.find(({ value }) => value === normalized);
    return {
      label: item?.label ?? term.trim(),
      href: getCategoryHref(categories, normalized.replace(/s$/, "").replace(/\s+/g, "-")),
    };
  });

  return (
    <section className="bg-[var(--brand-cream)] py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
          <div>
            <p className="eyebrow mb-1.5">The full collection</p>
            <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading}</h2>
          </div>
          <Link
            href="/category/shop-by-category"
            className="border-b border-[var(--brand-gold)]/50 pb-1 text-[10px] uppercase tracking-[0.16em] text-[var(--brand-plum)]"
          >
            View all styles
          </Link>
        </div>

        <nav aria-label="Shop jewellery styles" className="mb-5 flex flex-wrap gap-2 sm:mb-6">
          {categoryLinks.map(({ label, href }) => (
            <Link
              key={`${label}-${href}`}
              href={href}
              className="rounded-full border border-[var(--brand-plum)]/15 bg-white px-3 py-1.5 text-xs text-[var(--brand-plum)] transition-colors hover:border-[var(--brand-gold)] hover:bg-[var(--brand-plum)] hover:text-white"
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-5 lg:gap-4">
          {products.slice(0, 12).map((product, index) => (
            <ProductCard key={product._id} data={product} eager={index < 4} />
          ))}
        </div>
      </div>
    </section>
  );
}
