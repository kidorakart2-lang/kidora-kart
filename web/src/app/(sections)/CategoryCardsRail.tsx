"use client";

import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import Image from "next/image";
import Link from "next/link";

import "swiper/css";

export interface CategoryCard {
  id: string;
  name: string;
  href: string;
  image: string;
}

/**
 * Category cards in a slider instead of a grid. `circle` shows the round
 * medallions used by "Shop by category"; `tile` shows the large image card
 * with a shop-now button.
 */
export default function CategoryCardsRail({
  items,
  variant = "circle",
}: {
  items: CategoryCard[];
  variant?: "circle" | "tile";
}) {
  if (items.length === 0) return null;

  const isCircle = variant === "circle";
  const loop = items.length > (isCircle ? 6 : 4);

  return (
    <Swiper
      modules={[Autoplay]}
      spaceBetween={12}
      slidesPerView={isCircle ? 3 : 1.15}
      loop={loop}
      autoplay={{ delay: 3400, disableOnInteraction: false, pauseOnMouseEnter: true }}
      speed={700}
      breakpoints={
        isCircle
          ? {
              320: { slidesPerView: 2.4, spaceBetween: 10 },
              480: { slidesPerView: 3, spaceBetween: 12 },
              768: { slidesPerView: 4, spaceBetween: 14 },
              1024: { slidesPerView: 6, spaceBetween: 18 },
            }
          : {
              480: { slidesPerView: 1.6, spaceBetween: 12 },
              768: { slidesPerView: 2.4, spaceBetween: 14 },
              1024: { slidesPerView: 3.2, spaceBetween: 18 },
            }
      }
      className="!pb-2"
    >
      {items.map((item) => (
        <SwiperSlide key={item.id} className="!h-auto">
          {isCircle ? (
            <Link href={item.href} className="group flex h-full flex-col items-center text-center">
              <span className="relative block aspect-square w-full max-w-[164px] rounded-full bg-white p-[4px] shadow-[0_18px_40px_-34px_rgba(74,37,66,0.65)] ring-1 ring-[var(--brand-gold)]/35 transition-all duration-300 group-hover:-translate-y-1 group-hover:ring-[var(--brand-gold)] sm:p-[6px]">
                <span
                  className="pointer-events-none absolute inset-[3px] rounded-full border border-dashed border-[var(--brand-rose)]"
                  aria-hidden="true"
                />
                <span className="relative block h-full w-full overflow-hidden rounded-full bg-[var(--brand-surface)]">
                  <Image
                    src={item.image}
                    alt={item.name}
                    fill
                    sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 16vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                  />
                </span>
              </span>
              <h3 className="display-heading mt-2.5 text-[13px] leading-tight sm:mt-3 sm:text-base lg:text-lg">
                {item.name}
              </h3>
            </Link>
          ) : (
            <Link href={item.href} className="group relative block h-48 overflow-hidden rounded-lg shadow-lg sm:h-56 lg:h-64">
              <Image
                src={item.image}
                alt={item.name}
                fill
                sizes="(max-width: 768px) 90vw, 33vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-110"
              />
              <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
                <span className="display-heading text-2xl tracking-wide text-[var(--brand-cream)] sm:text-3xl lg:text-4xl">
                  {item.name}
                </span>
                <span className="rounded-full bg-white/95 px-4 py-1.5 text-[10px] uppercase tracking-[0.18em] text-[var(--brand-plum)]">
                  Shop now
                </span>
              </span>
            </Link>
          )}
        </SwiperSlide>
      ))}
    </Swiper>
  );
}
