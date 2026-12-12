"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Swiper, SwiperSlide, useSwiper } from "swiper/react";
import { A11y, Pagination } from "swiper/modules";
import type { Swiper as SwiperInstance } from "swiper";
import "swiper/css";
import "swiper/css/pagination";
import { heroCopy } from "@banner";
import type { BannerItem } from "@/types";
import BannerPicture from "./BannerPicture";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const slideSpeed = 300;

function CarouselControls() {
  const swiper = useSwiper();
  const buttonStyle = "absolute top-1/2 z-20 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-white/50 bg-[#2a1a27]/80 text-white hover:bg-[#2a1a27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:grid";
  return (
    <>
      <button type="button" className={buttonStyle + " left-1"} aria-label="Previous slide" onClick={() => swiper?.slidePrev()}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button type="button" className={buttonStyle + " right-1"} aria-label="Next slide" onClick={() => swiper?.slideNext()}>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </>
  );
}
function SlideContent({ banner, showImage, priority, lazy }: {
  banner: BannerItem; showImage: boolean; priority: boolean; lazy?: boolean;
}) {
  const href = banner.link?.url;
  const linkProps = banner.link?.type === "external" ? { target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <div className="relative h-full w-full overflow-hidden">
      {showImage && <BannerPicture banner={banner} priority={priority} lazy={lazy} preserveFallback />}
      {banner.hideTextButton ? (
        href && <Link href={href} {...linkProps} className="absolute inset-0 focus-visible:outline focus-visible:-outline-offset-4"
          aria-label={banner.ctaLabel || banner.altText || "Browse featured collection"} />
      ) : (
        <>
          <div aria-hidden="true" className="ratnavya-banner-tint" />
          <div className="ratnavya-banner-copy">
            <p className="eyebrow mb-2 hidden sm:block">{heroCopy.eyebrow}</p>
            <h2 className="display-heading !text-inherit">
              {banner.title || heroCopy.title}<br />
              <span className="accent-italic">{banner.subtitle || (banner.title ? "" : heroCopy.subtitle)}</span>
            </h2>
            <p className="banner-description">{heroCopy.description}</p>
            <div className="banner-actions">
              <Link href={href || "/category/shop-by-category"} {...linkProps} className="btn-gold">
                {banner.ctaLabel || heroCopy.primary}<ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link href="#about-ratnavya" className="btn-ghost-gold">{heroCopy.secondary}</Link>
            </div>
          </div>
          <div aria-hidden="true" className="ratnavya-banner-fade" />
        </>
      )}
    </div>
  );
}

export default function BannerSlider({ slides, priority = true }: { slides: BannerItem[]; priority?: boolean }) {
  const [active, setActive] = useState(0);
  const [visited, setVisited] = useState([0]);
  const swiper = useRef<SwiperInstance | null>(null);
  useEffect(() => {
    const preference = window.matchMedia(reducedMotionQuery);
    const updateSpeed = () => {
      if (swiper.current) swiper.current.params.speed = preference.matches ? 0 : slideSpeed;
    };
    preference.addEventListener("change", updateSpeed);
    return () => preference.removeEventListener("change", updateSpeed);
  }, []);
  if (!slides.length) return null;
  if (slides.length === 1) return <SlideContent banner={slides[0]} showImage priority={priority} lazy={!priority} />;
  return (
    <Swiper
      modules={[A11y, Pagination]}
      pagination={{ clickable: true }}
      loop
      speed={slideSpeed}
      onSwiper={(instance) => {
        swiper.current = instance;
        instance.params.speed = window.matchMedia(reducedMotionQuery).matches ? 0 : slideSpeed;
      }}
      a11y={{ containerRoleDescriptionMessage: "Carousel", containerMessage: "Featured banners" }}
      onRealIndexChange={({ realIndex }) => {
        setActive(realIndex);
        setVisited((previous) => previous.includes(realIndex) ? previous : [...previous, realIndex]);
      }}
      className="hero-carousel h-full w-full"
    >
      {slides.map((banner, index) => (
        <SwiperSlide key={banner._id ?? index}>
          <div className="h-full" inert={index !== active} aria-hidden={index !== active}>
            <SlideContent banner={banner} showImage={visited.includes(index)} priority={priority && index === 0}
              lazy={!priority && index === 0 && active === 0} />
          </div>
        </SwiperSlide>
      ))}
      <CarouselControls />
    </Swiper>
  );
}
