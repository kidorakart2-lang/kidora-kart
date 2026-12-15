"use client";

import { useId } from "react";
import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperClass } from "swiper";
import { Autoplay, Navigation } from "swiper/modules";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import ProductCard from "@/components/comman/ProductCard";
import type { ProductData } from "@/types";

import "swiper/css";
import "swiper/css/navigation";

/**
 * Products in a horizontal slider with arrows. Same header as the grid, so a
 * section can switch between a grid and a slider without looking different.
 * On small screens the cards are wide (about 1.4 visible) so the slider stays
 * readable.
 */
export default function ProductSlider({
  data,
  heading,
  eyebrow = "Ratnavya edit",
  href = "/category/shop-by-category",
  limit = 12,
}: {
  data: ProductData[];
  heading: string;
  eyebrow?: string;
  href?: string;
  limit?: number;
}) {
  // Unique selector strings keep Swiper's arrows out of refs during render.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const prevClass = `rail-prev-${uid}`;
  const nextClass = `rail-next-${uid}`;

  const products = data.slice(0, limit);
  if (!products.length) return null;

  return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
          <div>
            <p className="eyebrow mb-1.5">{eyebrow}</p>
            <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading}</h2>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              className={`${prevClass} rail-arrow text-[var(--brand-plum)]`}
              aria-label={`Previous ${heading}`}
              type="button"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className={`${nextClass} rail-arrow text-[var(--brand-plum)]`}
              aria-label={`Next ${heading}`}
              type="button"
            >
              <ChevronRight size={16} />
            </button>
            <Link
              href={href}
              className="section-view-all"
              aria-label={`View all ${heading || "products"}`}
            >
              View all
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <Swiper
          modules={[Autoplay, Navigation]}
          spaceBetween={12}
          slidesPerView="auto"
          autoplay={{
            delay: 4200,
            disableOnInteraction: false,
            pauseOnMouseEnter: true,
          }}
          speed={700}
          grabCursor
          observer
          observeParents
          navigation={{ prevEl: `.${prevClass}`, nextEl: `.${nextClass}` }}
          onSwiper={(swiper: SwiperClass) => {
            // Cards can measure as zero-width before fonts and images settle.
            swiper.update();
            requestAnimationFrame(() => swiper.update());
            if (typeof document !== "undefined" && "fonts" in document) {
              document.fonts.ready.then(() => swiper.update());
            }
          }}
          className="!py-1"
        >
          {products.map((product, index) => (
            <SwiperSlide
              key={product._id}
              className="!h-auto !w-[72%] sm:!w-[43%] md:!w-[31%] lg:!w-[23.5%] xl:!w-[19%]"
            >
              <ProductCard data={product} eager={index < 5} />
            </SwiperSlide>
          ))}
        </Swiper>
      </div>
    </section>
  );
}
