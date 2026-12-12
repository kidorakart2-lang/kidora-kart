"use client";

import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import "swiper/css";

export type CategoryLayout = "slider" | "grid";
export type CategoryStyle = "medallion" | "tile" | "card";

export interface CategoryItem {
  id: string;
  name: string;
  href: string;
  image: string;
}

/**
 * Category items in a slider or a grid. The style decides the card shape:
 * `medallion` is a round image with the name under it, `tile` is a square image
 * with the name on the picture, `card` is a tall picture card with "Shop now".
 */
export default function CategorySectionView({
  items,
  layout,
  style,
  heading,
  eyebrow,
  viewAllHref,
}: {
  items: CategoryItem[];
  layout: CategoryLayout;
  style: CategoryStyle;
  heading?: string;
  eyebrow?: string;
  viewAllHref?: string;
}) {
  if (items.length === 0) return null;

  const slideWidth =
    style === "medallion"
      ? { base: "!w-[31%]", sm: "sm:!w-[22%]", md: "md:!w-[17%]", lg: "lg:!w-[15.5%]" }
      : style === "tile"
        ? { base: "!w-[42%]", sm: "sm:!w-[30%]", md: "md:!w-[23%]", lg: "lg:!w-[18%]" }
        : { base: "!w-[78%]", sm: "sm:!w-[55%]", md: "md:!w-[38%]", lg: "lg:!w-[31%]" };

  const gridClass =
    style === "medallion"
      ? "grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 lg:gap-4"
      : style === "tile"
        ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4"
        : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <section className="w-full overflow-hidden bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">
              <span className="mr-2">✦</span>
              {eyebrow || "Shop by category"}
            </p>
            <h2 className="display-heading mt-2 text-2xl sm:text-3xl lg:text-4xl">
              {heading || "Find your everyday forever"}
            </h2>
          </div>
          {viewAllHref && (
            <Link
              href={viewAllHref}
              className="flex shrink-0 items-center gap-2 border-b border-[var(--brand-gold)]/50 pb-1 text-[9px] uppercase tracking-[0.16em] text-[var(--brand-plum)] sm:text-[10px]"
            >
              View all
              <ArrowRight size={12} />
            </Link>
          )}
        </div>

        {layout === "grid" ? (
          <div className={gridClass}>
            {items.map((item) => (
              <CategoryCard key={item.id} item={item} style={style} />
            ))}
          </div>
        ) : (
          <Swiper
            modules={[Autoplay]}
            spaceBetween={12}
            slidesPerView="auto"
            loop={items.length > 4}
            autoplay={{ delay: 3400, disableOnInteraction: false, pauseOnMouseEnter: true }}
            speed={700}
            className="!pb-2"
          >
            {items.map((item) => (
              <SwiperSlide
                key={item.id}
                className={`!h-auto ${slideWidth.base} ${slideWidth.sm} ${slideWidth.md} ${slideWidth.lg}`}
              >
                <CategoryCard item={item} style={style} />
              </SwiperSlide>
            ))}
          </Swiper>
        )}
      </div>
    </section>
  );
}

function CategoryCard({ item, style }: { item: CategoryItem; style: CategoryStyle }) {
  if (style === "medallion") {
    return (
      <Link href={item.href} className="group flex h-full flex-col items-center text-center">
        <span className="relative block aspect-square w-full max-w-[164px] rounded-full bg-white p-[4px] ring-1 ring-[var(--brand-gold)]/35 transition-all duration-300 group-hover:-translate-y-1 group-hover:ring-[var(--brand-gold)] sm:p-[6px]">
          <span className="relative block h-full w-full overflow-hidden rounded-full bg-[var(--brand-surface)]">
            <Image
              src={item.image}
              alt={item.name}
              fill
              sizes="(max-width: 640px) 30vw, 16vw"
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
            />
          </span>
        </span>
        <h3 className="display-heading mt-2.5 text-[13px] leading-tight sm:text-base lg:text-lg">
          {item.name}
        </h3>
      </Link>
    );
  }

  if (style === "tile") {
    return (
      <Link href={item.href} className="group block h-full">
        <span className="relative block aspect-square w-full overflow-hidden rounded-lg bg-[var(--brand-surface)] ring-1 ring-[var(--brand-gold)]/25 transition-shadow group-hover:ring-[var(--brand-gold)]/60">
          <Image
            src={item.image}
            alt={item.name}
            fill
            sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 24vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
          />
          <span className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[var(--brand-plum)]/70 via-transparent to-transparent p-2">
            <span className="text-center text-[10px] uppercase tracking-[0.18em] text-[var(--brand-cream)]">
              {item.name}
            </span>
          </span>
        </span>
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      className="group relative block h-56 overflow-hidden rounded-lg shadow-lg sm:h-64 lg:h-72"
    >
      <Image
        src={item.image}
        alt={item.name}
        fill
        sizes="(max-width: 768px) 80vw, 33vw"
        className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
        <span className="display-heading text-2xl tracking-wide text-[var(--brand-cream)] sm:text-3xl">
          {item.name}
        </span>
        <span className="rounded-full bg-white/95 px-4 py-1.5 text-[10px] uppercase tracking-[0.18em] text-[var(--brand-plum)]">
          Shop now
        </span>
      </span>
    </Link>
  );
}
