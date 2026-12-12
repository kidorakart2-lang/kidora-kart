"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import ProductCard from "@/components/comman/ProductCard";
import type { ProductData } from "@/types";

import "swiper/css";

/**
 * Product grid. Phones get a slider instead, because one grid column is too
 * narrow there; from 640 px the cards sit in rows.
 */
export default function ProductGridView({
  data,
  heading,
  eyebrow = "Ratnavya edit",
  href,
  limit = 12,
}: {
  data: ProductData[];
  heading?: string;
  eyebrow?: string;
  href: string;
  limit?: number;
}) {
  const products = data.slice(0, limit);
  const [isPhone, setIsPhone] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setIsPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!products.length) return null;

  return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-5 flex items-end justify-between gap-3 sm:mb-7">
          <div>
            <p className="eyebrow mb-1.5">{eyebrow}</p>
            <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading}</h2>
          </div>
          <Link
            href={href}
            className="shrink-0 border-b border-[var(--brand-gold)]/50 pb-1 text-[9px] uppercase tracking-[0.16em] text-[var(--brand-plum)] sm:text-[10px]"
          >
            View all
          </Link>
        </div>

        {isPhone ? (
          <Swiper spaceBetween={10} slidesPerView={1.35} className="!pb-1">
            {products.map((product, index) => (
              <SwiperSlide key={product._id} className="!h-auto">
                <ProductCard data={product} eager={index < 2} />
              </SwiperSlide>
            ))}
          </Swiper>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-5 lg:gap-4">
            {products.map((product, index) => (
              <ProductCard key={product._id} data={product} eager={index < 4} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
