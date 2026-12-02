import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cacheLife, cacheTag } from "next/cache"
import { serverFetch } from "@/lib/server-fetch"
import BannerSlider from "./BannerSlider"
import { TAG_HOMEPAGE } from "@/lib/revalidation-tags"
import type { BannerItem } from "@/types"

async function GetBanners() {
  "use cache";
  cacheLife("homepage");
  cacheTag(TAG_HOMEPAGE);

  try {
    const res = await serverFetch("/api/website/banner", { timeout: 5000 })
    const data = await res.json()
    return (data._data as BannerItem[]) ?? []
  } catch {
    return []
  }
}

async function FeaturedBannerImages() {
  const banners = (await GetBanners()) ?? []

  const slides = banners.map((item) => ({
    src: item.image,
    href: item.link?.url || undefined,
    external: item.link?.type === "external",
    hideTextButton: item.hideTextButton,
  }))

  return slides.length ? <BannerSlider slides={slides} overlay={<HeroCopy />} /> : null;
}

export function HeroCopy() {
  return (
    <div className="relative z-20 max-w-xl px-5 sm:px-8 lg:px-14">
      <p className="eyebrow mb-5">
        <span className="mr-2 text-[var(--brand-gold)]">✦</span>
        Fashion jewellery
      </p>

      <h2 className="display-heading text-4xl leading-[1.08] text-[var(--brand-cream)] sm:text-5xl lg:text-6xl">
        A Touch of Royalty.
        <br />
        <span className="accent-italic">A Lifetime of Beauty.</span>
      </h2>

      <p className="mt-5 max-w-md text-sm leading-relaxed text-[var(--brand-cream)]/75 sm:text-base">
        Explore earrings, necklaces and bangles for everyday wear, celebrations and gifting.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link href="/category/shop-by-category" className="btn-gold pointer-events-auto">
          Shop Now
          <ArrowRight size={15} />
        </Link>
        <Link href="#about-ratnavya" className="btn-ghost-gold pointer-events-auto">
          Our Story
        </Link>
      </div>
    </div>
  );
}

export function Hero({ children }: { children: ReactNode }) {
  return (
    <section
      className="jb-hero relative w-full overflow-hidden bg-[#4b3147]"
      aria-label="Featured collections"
    >
      <h1 className="sr-only">Ratnavya fashion jewellery</h1>
      <div className="relative h-[78vh] min-h-[520px] w-full">
        <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_70%_10%,#7d5a74_0%,#4b3147_45%,#2a1a27_100%)]">
          <div className="ornament-band absolute inset-x-0 top-0 opacity-30" aria-hidden="true" />
          {children}
        </div>
      </div>

      {/* Soft seam into the cream page below */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-[var(--brand-cream)]/10" />
    </section>
  );
}

export default function DefaultBanner() {
  return (
    <Hero>
      <Suspense fallback={null}><FeaturedBannerImages /></Suspense>
    </Hero>
  );
}
