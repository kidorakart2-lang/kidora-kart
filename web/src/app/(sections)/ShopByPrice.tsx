"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";
import type { CategoryData } from "@/types";
import { getCategoryHref } from "@/lib/category-nav";

const PRICE_BANDS = [
  { label: "₹199", priceFrom: 0, priceTo: 199 },
  { label: "₹200–₹499", priceFrom: 200, priceTo: 499 },
  { label: "₹500–₹799", priceFrom: 500, priceTo: 799 },
  { label: "₹800–₹1,499", priceFrom: 800, priceTo: 1499 },
];

export default function ShopByPrice({ heading, bands }: { heading?: string; bands?: { label?: string; min?: number; max?: number }[] }) {
  const navigation = useSelector((state: RootState) => state.ui.navigation);
  const categories = (navigation as { _data?: CategoryData[] })?._data ?? [];
  const categoryHref = getCategoryHref(categories);
  const items = bands && bands.length > 0
    ? bands.map((band, index) => ({
        label: band.label ?? "",
        priceFrom: Number(band.min) || PRICE_BANDS[index]?.priceFrom || 0,
        priceTo: Number(band.max) || PRICE_BANDS[index]?.priceTo || 0,
      }))
    : PRICE_BANDS;

  return (
    <section className="w-full overflow-hidden bg-white py-9 lg:py-12">
      <div className="section-container">
        <div className="mb-7 text-center lg:mb-9">
          <p className="eyebrow mb-4">
            <span className="mr-2">✦</span>
            Shop by price
          </p>
          <h2 className="display-heading text-3xl sm:text-4xl lg:text-[2.75rem]">
            {heading ? (
              heading
            ) : (
              <>
                A little luxury,{" "}
                <span className="accent-italic">at every price.</span>
              </>
            )}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
          {items.map((item, index) => {
            // Second card is the featured one — the reference's deep rose panel.
            const featured = index === 1;
            // Build the text from the numbers so a saved label can never
            // repeat the rupee sign or the word "Under".
            const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;
            const priceText = item.priceFrom <= 0
              ? money(item.priceTo)
              : `${money(item.priceFrom)} – ${money(item.priceTo)}`;
            const eyebrow = item.priceFrom <= 0 ? "Under" : "Between";
            const href = `${categoryHref}${categoryHref.includes("?") ? "&" : "?"}min=${item.priceFrom}&max=${item.priceTo}`;

            return (
              <Link
                key={item.label + index}
                href={href}
                className={`price-card group block ${featured ? "price-card-featured" : ""}`}
              >
                <div className="price-spine" aria-hidden="true" />

                <div>
                  <p
                    className={`text-[10px] uppercase tracking-[0.3em] ${
                      featured ? "text-white/70" : "text-[var(--brand-mauve)]"
                    }`}
                  >
                    {eyebrow}
                  </p>
                  <p
                    className={`font-semibold mt-2 text-2xl sm:text-[1.75rem] ${
                      featured ? "text-white" : "text-[var(--brand-ink)]"
                    }`}
                  >
                    {priceText}
                  </p>
                </div>

                <span
                  className={`mt-8 inline-flex items-center gap-2 text-[13px] transition-colors ${
                    featured
                      ? "text-white/90 group-hover:text-white"
                      : "text-[var(--brand-ink)]/75 group-hover:text-[var(--brand-plum)]"
                  }`}
                >
                  Shop collection
                  <span
                    className={`grid size-6 place-items-center rounded-full border ${
                      featured
                        ? "border-white/50"
                        : "border-[var(--brand-gold)]/60 text-[var(--brand-gold-dark)]"
                    }`}
                  >
                    <ArrowRight size={11} />
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
