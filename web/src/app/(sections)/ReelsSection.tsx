"use client";

import { useState } from "react";
import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import { Autoplay } from "swiper/modules";
import { Play } from "lucide-react";

import "swiper/css";

export interface ReelItem {
  /** Direct video file (mp4/webm). Plays inline when it is set. */
  video?: string;
  /** Poster image shown before the video plays. */
  poster?: string;
  /** Caption under the card. */
  title?: string;
  /** Where a click goes when there is no video, e.g. an Instagram reel. */
  href?: string;
}

/**
 * Vertical 9:16 reels rail. Each card plays its video inline (muted, looping)
 * when it has one, otherwise it links to the URL from the admin panel.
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
  const [playing, setPlaying] = useState<number | null>(null);
  const reels = items.filter((item) => item?.video || item?.poster || item?.href);
  if (reels.length === 0) return null;

  return (
    <section className="overflow-hidden bg-[var(--brand-plum)] py-10 lg:py-14">
      <div className="section-container">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--brand-gold)]">
              {eyebrow}
            </p>
            <h2 className="display-heading mt-2 text-2xl text-[var(--brand-cream)] sm:text-3xl lg:text-4xl">
              {heading ?? "See it in motion"}
            </h2>
          </div>
        </div>

        <Swiper
          modules={[Autoplay]}
          spaceBetween={12}
          slidesPerView="auto"
          loop={reels.length > 4}
          autoplay={{ delay: 4200, disableOnInteraction: false, pauseOnMouseEnter: true }}
          speed={700}
          className="!pb-2"
        >
          {reels.map((reel, index) => {
            const card = (
              <>
                <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-xl bg-black/40">
                  {reel.video && playing === index ? (
                    <video
                      src={reel.video}
                      poster={reel.poster}
                      className="h-full w-full object-cover"
                      autoPlay
                      muted
                      loop
                      playsInline
                      controls
                    />
                  ) : (
                    <>
                      {reel.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={reel.poster}
                          alt={reel.title ?? "Reel"}
                          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <span className="absolute inset-0 bg-[radial-gradient(120%_120%_at_30%_20%,#7d5a74,#2a1a27)]" />
                      )}
                      <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                      <span className="absolute inset-0 grid place-items-center">
                        <span className="grid size-11 place-items-center rounded-full bg-white/90 text-[var(--brand-plum)] shadow-lg">
                          <Play size={16} fill="currentColor" />
                        </span>
                      </span>
                    </>
                  )}
                  {reel.title && (
                    <span className="absolute inset-x-0 bottom-0 line-clamp-2 p-3 text-[11px] leading-snug text-white">
                      {reel.title}
                    </span>
                  )}
                </span>
              </>
            );

            return (
              <SwiperSlide
                key={`${reel.video ?? reel.href ?? "reel"}-${index}`}
                className="!h-auto !w-[42%] sm:!w-[30%] md:!w-[24%] lg:!w-[18%] xl:!w-[15.5%]"
              >
                {reel.href && !reel.video ? (
                  <Link
                    href={reel.href}
                    target={reel.href.startsWith("http") ? "_blank" : undefined}
                    rel={reel.href.startsWith("http") ? "noopener noreferrer" : undefined}
                    className="group block"
                  >
                    {card}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPlaying(reel.video ? index : null)}
                    aria-label={reel.title ? `Play ${reel.title}` : "Play reel"}
                    className="group block w-full cursor-pointer text-left"
                  >
                    {card}
                  </button>
                )}
              </SwiperSlide>
            );
          })}
        </Swiper>
      </div>
    </section>
  );
}
