import { Suspense, type CSSProperties, type ReactNode } from "react";
import BannerSlider from "./BannerSlider";
import { getWebsiteBanners } from "@/lib/home-data";
import { bannerRatio, bannerSpec } from "@banner";

async function FeaturedBannerImages() {
  const banners = (await getWebsiteBanners()).filter((banner) => !banner.placement || banner.placement === "homepage");
  return <BannerSlider slides={banners} />;
}

const dimensions = {
  "--hero-desktop": bannerRatio("desktop"),
  "--hero-tablet": bannerRatio("tablet"),
  "--hero-mobile": bannerRatio("mobile"),
  maxWidth: bannerSpec.desktop.width,
} as CSSProperties;

export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="jb-hero relative w-full overflow-hidden bg-[#4b3147]" aria-label="Featured collections">
      <h1 className="sr-only">Ratnavya fashion jewellery</h1>
      <div style={dimensions} className="ratnavya-banner-frame mx-auto w-full aspect-(--hero-mobile) sm:aspect-(--hero-tablet) lg:aspect-(--hero-desktop) sm:max-h-[82svh]">
        <div className="ornament-band pointer-events-none absolute inset-x-0 top-0 z-10 opacity-30" aria-hidden="true" />
        <div className="absolute inset-0">{children}</div>
      </div>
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
