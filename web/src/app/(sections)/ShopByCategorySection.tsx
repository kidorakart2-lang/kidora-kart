import { getNavCategories } from "@/lib/home-data";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import CategoryCardsRail from "./CategoryCardsRail";

const FALLBACKS = [
  "/images/products/silver-earrings.webp",
  "/images/products/pearl-necklace.webp",
  "/images/products/cuban-chain.webp",
  "/images/products/silver-bangle.webp",
  "/images/products/payal-anklet.webp",
  "/images/products/dori-waist-chain.webp",
];

/**
 * Light, editorial category rail — circular medallions with a double gold
 * ring, serif captions and a soft pink halo behind the section.
 */
export default async function ShopByCategorySection({ heading }: { heading?: string } = {}) {
  const categories = (await getNavCategories())
    .filter((cat) => cat?.name && cat?.slug)
    .slice(0, 6);

  if (categories.length === 0) return null;

  return (
    <section className="relative overflow-hidden bg-white py-8 lg:py-10">
      {/* soft pink halo + thin gold orbit */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[980px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(247,226,234,0.85),rgba(247,226,234,0)_78%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-10 hidden h-[380px] w-[1040px] -translate-x-1/2 rounded-[50%] border border-[var(--brand-gold)]/20 lg:block"
        aria-hidden="true"
      />

      <div className="section-container relative z-10">
        <div className="flex flex-col items-center text-center">
          <p className="eyebrow">
            <span className="mr-2">✦</span>
            Shop by category
          </p>
          <h2 className="display-heading mt-4 text-3xl sm:text-4xl lg:text-[2.75rem]">
            {heading || (
              <>
                Find Your <span className="accent-italic">Everyday Forever</span>
              </>
            )}
          </h2>
          <p className="mt-4 max-w-xl text-[13px] leading-relaxed text-[var(--brand-ink)]/70 sm:text-sm">
            From quiet everyday studs to pieces made for the biggest moments —
            explore the collections and find yours.
          </p>
        </div>

        <div className="mt-6 lg:mt-7">
          <CategoryCardsRail
            variant="circle"
            items={categories.map((cat, index) => ({
              id: cat._id ?? cat.slug,
              name: cat.name || "Jewellery",
              href: `/category/${cat.slug}`,
              image:
                cat.image ||
                FALLBACKS[index % FALLBACKS.length] ||
                "/images/products/silver-earrings.webp",
            }))}
          />
        </div>

        <div className="mt-8 flex justify-center">
          <Link
            href="/category/shop-by-category"
            className="inline-flex items-center gap-2 border-b border-[var(--brand-gold)]/50 pb-1 text-[10.5px] uppercase tracking-[0.22em] text-[var(--brand-plum)] transition-colors hover:border-[var(--brand-gold)] hover:text-[var(--brand-gold-dark)]"
          >
            View all collections
            <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </section>
  );
}
