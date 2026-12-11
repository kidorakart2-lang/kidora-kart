"use client";

import Image from "next/image";
import { Swiper, SwiperSlide } from "swiper/react";
import { A11y, Pagination, Navigation } from "swiper/modules";
import "swiper/css";
import "swiper/css/pagination";
import "swiper/css/navigation";
import Link from "next/link";
import type { ReactNode } from "react";

export interface Slide {
  src: string;
  href?: string;
  external?: boolean;
  hideTextButton?: boolean;
}

interface BannerSliderProps {
  slides: Slide[];
  overlay?: ReactNode;
}

export default function BannerSlider({ slides, overlay }: BannerSliderProps) {
  if (!slides.length) return null;
  return (
    <Swiper
      modules={[A11y, Pagination, Navigation]}
      pagination={slides.length > 1 ? { clickable: true } : false}
      navigation={slides.length > 1}
      loop={slides.length > 1}
      speed={300}
      className="h-full w-full"
    >
      {slides.map((slide, i) => (
        <SwiperSlide key={i}>
          <div className="relative h-full w-full">
            <Image
              width={1920}
              height={1080}
              src={slide.src}
              alt=""
              className="h-full w-full object-cover object-center"
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : undefined}
              sizes="100vw"
            />
            {!slide.hideTextButton && (
              <>
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#4b3147_0%,rgba(75,49,71,0.88)_34%,rgba(75,49,71,0.35)_62%,rgba(75,49,71,0.05)_100%)]" />
                {overlay && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center">
                    {overlay}
                  </div>
                )}
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-[var(--brand-cream)]/10" />
              </>
            )}
            {slide.href && (
              <Link href={slide.href} target={slide.external ? "_blank" : undefined}
                rel={slide.external ? "noopener noreferrer" : undefined}
                className="absolute inset-0 focus-visible:outline focus-visible:-outline-offset-4"
                aria-label="Browse featured collection" />
            )}
          </div>
        </SwiperSlide>
      ))}
    </Swiper>
  );
}
