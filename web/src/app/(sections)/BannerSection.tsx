import { Hero } from "./DefaultBanner";
import BannerSlider from "./BannerSlider";
import { PromoBannerSection } from "./PromoBannerSection";
import { getWebsiteBanners } from "@/lib/home-data";

export interface BannerSectionProps {
  /** `slider` plays several banners; `single` shows one promo image. */
  mode?: "slider" | "single";
  selectedBannerIds?: string[];
  /** Used by `single` when no banner is picked. */
  image?: string;
  heading?: string;
  buttonText?: string;
  buttonUrl?: string;
  priority?: boolean;
}

/**
 * Banner section. A slider of banners uses the editorial hero. A single promo
 * uses the full-height promo layout, with a banner or a plain image.
 */
export default async function BannerSection({
  mode = "slider",
  selectedBannerIds,
  image,
  heading,
  buttonText,
  buttonUrl,
  priority = false,
}: BannerSectionProps) {
  if (mode === "single") {
    const banners = await getWebsiteBanners();
    const picked = selectedBannerIds?.[0]
      ? banners.find((banner) => banner._id === selectedBannerIds[0])
      : undefined;

    if (picked || image) {
      return (
        <PromoBannerSection
          heading={heading}
          buttonText={buttonText}
          buttonUrl={picked?.link?.url || buttonUrl}
          artwork={picked ?? { image }}
          hideTextButton={picked?.hideTextButton}
        />
      );
    }
    return null;
  }

  const allBanners = await getWebsiteBanners();
  const banners =
    selectedBannerIds && selectedBannerIds.length > 0
      ? allBanners.filter((banner) => banner._id && selectedBannerIds.includes(banner._id))
      : allBanners.filter((banner) => !banner.placement || banner.placement === "homepage");

  if (!banners.length) return null;

  return (
    <Hero>
      <BannerSlider slides={banners} priority={priority} />
    </Hero>
  );
}
