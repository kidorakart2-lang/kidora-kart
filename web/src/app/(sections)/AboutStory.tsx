import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Story collage images, matched to their slots by aspect ratio:
 * - 1 (1086×1358 portrait) fills the tall arch
 * - 2 (1254×1254 square) fills the wide pill
 * - 3 (1122×1402 portrait) fills the lower panel
 */
const STORY_IMAGES = [
  { src: "/images/our-story-1.webp", alt: "Floral necklace styled on slate" },
  { src: "/images/our-story-2.webp", alt: "Rose gold bow earrings on silk" },
  { src: "/images/our-story-3.webp", alt: "Evil eye charm bangle" },
];

/**
 * Editorial "about us" spread — serif copy on the left, an asymmetric
 * arch-and-pill collage on the right, drawn together with fine gold line art.
 */
export default function AboutStory() {
  return (
    <section id="about-ratnavya" className="relative overflow-hidden bg-white py-9 lg:py-12">
      {/* fine gold editorial line work */}
      <svg
        viewBox="0 0 720 520"
        className="pointer-events-none absolute right-0 top-0 h-full w-[58%] text-[var(--brand-gold)]/35"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M60 470 C 190 320, 330 240, 700 120"
          stroke="currentColor"
          strokeWidth="1"
        />
        <path
          d="M300 520 C 380 380, 520 320, 720 300"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle cx="610" cy="86" r="58" stroke="currentColor" strokeWidth="1" />
        <circle cx="352" cy="316" r="4" fill="currentColor" />
      </svg>

      <div className="section-container relative z-10 grid items-center gap-8 lg:grid-cols-[1fr_1.02fr] lg:gap-12">
        <div className="max-w-xl">
          <p className="eyebrow mb-5">
            <span className="mr-2">✦</span>
            The story behind the sparkle
          </p>

          <h2 className="display-heading text-[2.25rem] leading-[1.06] sm:text-5xl lg:text-[3.6rem]">
            More Than Jewellery.
            <br />
            <span className="accent-italic">A Legacy of Elegance.</span>
          </h2>

          <p className="mt-7 max-w-lg text-[14px] leading-[1.9] text-[var(--brand-ink)]/65 sm:text-[15px]">
            We believe every piece holds a story. From meaningful celebrations
            to everyday moments, our jewellery is chosen to make life&apos;s
            most beautiful memories even more special. With an eye for timeless
            beauty and a passion for fine craft, we bring you designs that
            celebrate your individuality.
          </p>

          <div className="mt-9 flex items-center gap-6">
            <Link href="/category/shop-by-category" className="btn-gold !px-7 !py-3.5">
              Explore the collection
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <span className="hidden h-px w-16 bg-[var(--brand-gold)]/50 sm:block" />
          </div>

        </div>

        {/* Arch + pill crops, echoing the reference's soft editorial shapes */}
        <div className="relative mx-auto w-full max-w-[560px]">
          <div className="grid grid-cols-5 gap-4 sm:gap-5">
            <div className="relative col-span-3 row-span-2 h-[360px] overflow-hidden rounded-t-[10rem] rounded-b-xl bg-[var(--brand-rose)] shadow-[0_26px_60px_-42px_rgba(74,37,66,0.65)] sm:h-[440px] sm:rounded-t-[13rem]">
              <Image
                src={STORY_IMAGES[0].src}
                alt={STORY_IMAGES[0].alt}
                fill
                sizes="(max-width: 1024px) 55vw, 27vw"
                className="object-cover"
              />
            </div>

            <div className="col-span-2 flex flex-col gap-4 sm:gap-5">
              <div className="relative h-[150px] overflow-hidden rounded-full ring-1 ring-[var(--brand-gold)]/30 sm:h-[168px]">
                <Image
                  src={STORY_IMAGES[1].src}
                  alt={STORY_IMAGES[1].alt}
                  fill
                  sizes="(max-width: 1024px) 36vw, 18vw"
                  className="object-cover"
                />
              </div>
              <div className="relative h-[194px] overflow-hidden rounded-xl ring-1 ring-[var(--brand-gold)]/30 sm:h-[252px]">
                <Image
                  src={STORY_IMAGES[2].src}
                  alt={STORY_IMAGES[2].alt}
                  fill
                  sizes="(max-width: 1024px) 36vw, 18vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>

          <div className="absolute -bottom-5 left-[6%] flex items-center gap-3 rounded-full border border-[var(--brand-gold)]/35 bg-white/95 px-5 py-3 shadow-[0_18px_36px_-26px_rgba(74,37,66,0.55)] backdrop-blur-sm">
            <span className="grid size-8 place-items-center rounded-full bg-[var(--brand-section-bg)] text-[var(--brand-gold-dark)]">
              ✦
            </span>
            <span className="text-[9.5px] uppercase leading-tight tracking-[0.18em] text-[var(--brand-ink)]/70">
              Crafted with
              <br />
              <span className="text-[var(--brand-plum)]">quiet luxury</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
