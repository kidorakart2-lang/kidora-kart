"use client";

import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import { Play } from "lucide-react";

import "swiper/css";

export interface ReelItem {
  /** Poster image for the reel card. */
  poster?: string;
  /** Instagram or YouTube reel link. Opens in a new tab. */
  href?: string;
  /** Caption under the poster. */
  title?: string;
}

/**
 * Up to three reels. Desktop shows them side by side; phones get a slider, so
 * one poster stays large. A tap opens the reel link.
 */
export default function ReelsSection({
  heading,
  eyebrow = "Ratnavya reels",
  items = [],
}: {
  heading?: string;
  eyebrow?: string;
  items?: ReelItem[];
}) {
  const reels = items.filter((item) => item?.poster || item?.href).slice(0, 3);
  if (reels.length === 0) return null;

  return (
    <section className="overflow-hidden bg-[var(--brand-plum)] py-10 lg:py-14">
      <div className="section-container">
        <div className="mb-6">
          <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--brand-gold)]">
            {eyebrow}
          </p>
          <h2 className="display-heading mt-2 text-2xl text-[var(--brand-cream)] sm:text-3xl lg:text-4xl">
            {heading || "See it in motion"}
          </h2>
        </div>

        <Swiper
          spaceBetween={12}
          slidesPerView={1.15}
          breakpoints={{
            500: { slidesPerView: 2.1, spaceBetween: 14 },
            768: { slidesPerView: 2.6, spaceBetween: 16 },
            1024: { slidesPerView: 3, spaceBetween: 18 },
          }}
          className="!pb-2"
        >
          {reels.map((reel, index) => (
            <SwiperSlide key={`${reel.href ?? "reel"}-${index}`} className="!h-auto">
              {reel.href ? (
                <Link
                  href={reel.href}
                  target={reel.href.startsWith("http") ? "_blank" : undefined}
                  rel={reel.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="group block"
                >
                  <ReelCard reel={reel} />
                </Link>
              ) : (
                <div className="group block">
                  <ReelCard reel={reel} />
                </div>
              )}
            </SwiperSlide>
          ))}
        </Swiper>
      </div>
    </section>
  );
}

function ReelCard({ reel }: { reel: ReelItem }) {
  return (
    <span className="relative block h-[280px] w-full overflow-hidden rounded-xl bg-black/40 sm:h-[320px] lg:h-[360px]">
      {reel.poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={reel.poster}
          alt={reel.title || "Reel"}
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          loading="lazy"
        />
      ) : (
        <span className="absolute inset-0 bg-[radial-gradient(120%_120%_at_30%_20%,#7d5a74,#2a1a27)]" />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid size-11 place-items-center rounded-full bg-white/90 text-[var(--brand-plum)] shadow-lg">
          <Play size={16} fill="currentColor" />
        </span>
      </span>
      {reel.title && (
        <span className="absolute inset-x-0 bottom-0 line-clamp-2 p-3 text-[11px] leading-snug text-white">
          {reel.title}
        </span>
      )}
    </span>
  );
}
