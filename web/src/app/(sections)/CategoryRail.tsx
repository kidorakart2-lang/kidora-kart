"use client";

import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import Image from "next/image";
import Link from "next/link";
import { useSelector } from "react-redux";
import { ArrowRight } from "lucide-react";
import type { RootState } from "@/redux/store/store";
import type { CategoryData } from "@/types";

import "swiper/css";

export type CategoryShape = "circle" | "square";

const FALLBACKS = [
  "/images/products/silver-earrings.webp",
  "/images/products/pearl-necklace.webp",
  "/images/products/cuban-chain.webp",
  "/images/products/silver-bangle.webp",
  "/images/products/payal-anklet.webp",
  "/images/products/dori-waist-chain.webp",
];

export interface CategoryRailItem {
  name: string;
  slug: string;
  image?: string;
}

interface CategoryRailProps {
  heading?: string;
  /** Circle shows round medallions, square shows framed tiles. */
  shape?: CategoryShape;
  /** Categories picked in the admin panel. Falls back to every category. */
  selected?: CategoryRailItem[];
}

/**
 * "Shop by category" rail. Shows the top-level categories, not the
 * subcategories — one medallion or tile per collection. The card shape is the
 * only difference between the two layouts, so both share one component.
 */
export default function CategoryRail({
  heading,
  shape = "square",
  selected,
}: CategoryRailProps) {
  const navigation = useSelector((state: RootState) => state.ui.navigation);
  const categories = (navigation as { _data?: CategoryData[] })?._data ?? [];

  const items: CategoryRailItem[] = selected?.length
    ? selected.filter((item) => item?.name && item?.slug)
    : categories
        .filter((cat) => cat?.name && cat?.slug)
        .slice(0, 8)
        .map((cat) => ({ name: cat.name as string, slug: cat.slug as string, image: cat.image }));

  if (items.length === 0) return null;

  const isCircle = shape === "circle";

  return (
    <section className="w-full overflow-hidden bg-white py-8 lg:py-10">
      <div className="section-container">
        <div className="mb-6 text-center lg:mb-8">
          <p className="eyebrow">
            <span className="mr-2">✦</span>
            Shop by category
          </p>
          <h2 className="display-heading mt-3 text-3xl sm:text-4xl lg:text-[2.75rem]">
            {heading || (
              <>
                Find Your <span className="accent-italic">Everyday Forever</span>
              </>
            )}
          </h2>
        </div>

        <Swiper
          modules={[Autoplay]}
          spaceBetween={12}
          slidesPerView={3}
          loop={items.length > 4}
          autoplay={{ delay: 3200, disableOnInteraction: false, pauseOnMouseEnter: true }}
          speed={700}
          breakpoints={{
            320: { slidesPerView: 2.4, spaceBetween: 10 },
            480: { slidesPerView: 3, spaceBetween: 12 },
            768: { slidesPerView: 4, spaceBetween: 14 },
            1024: { slidesPerView: 6, spaceBetween: 18 },
          }}
          className="!pb-2"
        >
          {items.map((item, index) => (
            <SwiperSlide key={item.slug} className="!h-auto">
              <Link
                href={`/category/${item.slug}`}
                className="group flex h-full flex-col items-center text-center"
              >
                <span
                  className={`relative block aspect-square w-full bg-white transition-all duration-300 group-hover:-translate-y-1 ${
                    isCircle
                      ? "max-w-[164px] overflow-hidden rounded-full p-[4px] ring-1 ring-[var(--brand-gold)]/35 group-hover:ring-[var(--brand-gold)] sm:p-[6px]"
                      : "overflow-hidden rounded-lg ring-1 ring-[var(--brand-gold)]/25 group-hover:ring-[var(--brand-gold)]/60"
                  }`}
                >
                  <span
                    className={`relative block h-full w-full overflow-hidden bg-[var(--brand-surface)] ${
                      isCircle ? "rounded-full" : "rounded-[6px]"
                    }`}
                  >
                    <Image
                      src={item.image || FALLBACKS[index % FALLBACKS.length]}
                      alt={item.name ?? "Category"}
                      fill
                      sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 16vw"
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    />
                    {!isCircle && (
                      <span className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[var(--brand-plum)]/70 via-transparent to-transparent p-2">
                        <span className="text-[10px] uppercase tracking-[0.18em] text-[var(--brand-cream)]">
                          {item.name}
                        </span>
                      </span>
                    )}
                  </span>
                </span>

                {isCircle && (
                  <h3 className="display-heading mt-2.5 text-[13px] leading-tight sm:text-base lg:text-lg">
                    {item.name}
                  </h3>
                )}
              </Link>
            </SwiperSlide>
          ))}
        </Swiper>

        <div className="mt-6 flex justify-center">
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
