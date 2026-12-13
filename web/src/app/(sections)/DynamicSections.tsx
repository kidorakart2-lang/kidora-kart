import dynamic from "next/dynamic";

import BannerSection from "./BannerSection";
import CategorySection from "./CategorySection";
import ProductSection from "./ProductSection";
import ImageSection from "./ImageSection";
import ReelsSection, { type ReelItem } from "./ReelsSection";
import WhyChooseUs from "./WhyChooseUs";
import { getProducts } from "@/lib/get-products";
import type { ProductData } from "@/types";
import {
  getHomeSections,
  fetchTestimonials,
  type HomeSection,
} from "@/lib/home-data";

const Testimonial = dynamic(() => import("./Testimonial"), {
  loading: () => <div className="h-80 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const ShopByPrice = dynamic(() => import("./ShopByPrice"), {
  loading: () => <div className="h-80 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const VideoSection = dynamic(() => import("./VideoSection").then((m) => ({ default: m.VideoSection })), {
  loading: () => <div className="h-[65vh] bg-muted animate-pulse mx-auto" />,
});
const BentoGrid = dynamic(() => import("@/components/bento"), {
  loading: () => <div className="h-64 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const MarqueeStrip = dynamic(() => import("./MarqueeStrip"));
const AboutStory = dynamic(() => import("./AboutStory"));
const SignatureEdit = dynamic(() => import("./SignatureEdit"));
const ClosingCta = dynamic(() => import("./ClosingCta"));

type Config = Record<string, unknown>;

/**
 * Old section types map to one of the five families. A page saved before the
 * restructure still renders, and the admin migration writes the new types.
 */
function normalize(type: string, config: Config): { type: string; config: Config } {
  const productSource = (config.productSource as string) || "new-arrivals";

  switch (type) {
    case "banner":
      return {
        type: "banner-section",
        config: {
          ...config,
          mode: (config.bannerMode as string) || "slider",
        },
      };
    case "promo-banner":
      return {
        type: "banner-section",
        config: {
          ...config,
          mode: "single",
          selectedBannerIds: config.selectedBannerId ? [config.selectedBannerId] : [],
          image: config.bannerImage,
        },
      };
    case "round-categories":
    case "shop-by-category":
      return {
        type: "category-section",
        config: { ...config, layout: "slider", style: "medallion", source: "catalog" },
      };
    case "square-categories":
      return {
        type: "category-section",
        config: { ...config, layout: "slider", style: "tile", source: "catalog" },
      };
    case "category-grid":
      return {
        type: "category-section",
        config: {
          ...config,
          layout: "slider",
          style: "card",
          source: "custom",
          picked: config.categoryItems ?? [],
        },
      };
    case "product-slider":
      return { type: "product-section", config: { ...config, layout: "slider", source: productSource } };
    case "product-grid":
      return { type: "product-section", config: { ...config, layout: "grid", source: productSource } };
    case "products-tab":
      return {
        type: "product-section",
        config: { ...config, layout: "grid", source: "search" },
      };
    case "reels":
      return { type: "reels-section", config };
    default:
      return { type, config };
  }
}

export default async function DynamicSections({
  sections: providedSections,
}: {
  sections?: HomeSection[];
} = {}) {
  const sections = providedSections ?? (await getHomeSections());

  if (sections.length === 0) return null;

  const visible = sections
    .filter((s) => !s.config?.hidden)
    .sort((a, b) => a.order - b.order);

  const firstHero = visible.find((section) => {
    const { type } = normalize(section.type, section.config ?? {});
    return type === "banner-section";
  });

  return (
    <>
      {visible.map((section) => (
        <DynamicSection key={section._id} section={section} leadHero={section === firstHero} />
      ))}
    </>
  );
}

async function DynamicSection({ section, leadHero }: { section: HomeSection; leadHero: boolean }) {
  const normalized = normalize(section.type, section.config ?? {});
  const type = normalized.type;
  const cfg = normalized.config;

  switch (type) {
    case "banner-section":
      return (
        <BannerSection
          mode={(cfg.mode as "slider" | "single") ?? "slider"}
          selectedBannerIds={cfg.selectedBannerIds as string[] | undefined}
          image={cfg.image as string | undefined}
          heading={cfg.heading as string | undefined}
          buttonText={cfg.buttonText as string | undefined}
          buttonUrl={cfg.buttonUrl as string | undefined}
          priority={leadHero}
        />
      );

    case "category-section":
      return (
        <CategorySection
          heading={cfg.heading as string | undefined}
          eyebrow={cfg.eyebrow as string | undefined}
          layout={(cfg.layout as "slider" | "grid") ?? "slider"}
          style={(cfg.style as "medallion" | "tile" | "card") ?? "medallion"}
          source={(cfg.source as "catalog" | "custom") ?? "catalog"}
          catalogLevel={(cfg.catalogLevel as "category" | "subcategory") ?? "category"}
          limit={Number(cfg.limit) || undefined}
          picked={cfg.picked as { name?: string; slug?: string; image?: string }[] | undefined}
          viewAllHref={cfg.viewAllHref as string | undefined}
        />
      );

    case "product-section":
      return (
        <ProductSection
          heading={cfg.heading as string | undefined}
          eyebrow={cfg.eyebrow as string | undefined}
          layout={(cfg.layout as "slider" | "grid") ?? "slider"}
          source={(cfg.source as never) ?? "new-arrivals"}
          categorySlug={cfg.categorySlug as string | undefined}
          searchTerms={cfg.searchTerms as string | undefined}
          limit={Number(cfg.limit) || 12}
          viewAllHref={cfg.viewAllHref as string | undefined}
        />
      );

    case "reels-section": {
      const items = (cfg.items as ReelItem[] | undefined) ?? [];
      if (!items.length) return null;
      return (
        <ReelsSection
          heading={cfg.heading as string | undefined}
          eyebrow={cfg.eyebrow as string | undefined}
          items={items}
        />
      );
    }

    case "image-section":
      return (
        <ImageSection
          image={cfg.image as string | undefined}
          alt={cfg.alt as string | undefined}
          eyebrow={cfg.eyebrow as string | undefined}
          heading={cfg.heading as string | undefined}
          caption={cfg.caption as string | undefined}
          href={cfg.href as string | undefined}
          linkLabel={cfg.linkLabel as string | undefined}
        />
      );

    case "shop-by-price":
      return <ShopByPrice heading={cfg.heading as string | undefined} bands={cfg.ranges as { label?: string; min?: number; max?: number }[] | undefined} />;

    case "why-choose-us":
      return <WhyChooseUs />;

    case "marquee":
      return <MarqueeStrip />;

    case "about-story":
      return <AboutStory />;

    case "signature-edit": {
      const products = (await getProducts("necklace")) as ProductData[];
      const unique = Array.from(new Map(products.map((product) => [product._id, product])).values());
      if (!unique.length) return null;
      return <SignatureEdit products={unique} />;
    }

    case "closing-cta":
      return <ClosingCta />;

    case "testimonial": {
      const testimonials = await fetchTestimonials();
      if (!testimonials || testimonials.length === 0) return null;
      return <Testimonial data={testimonials} />;
    }

    case "video":
      return (
        <VideoSection
          heading={cfg.heading as string | undefined}
          subtitle={cfg.subtitle as string | undefined}
          buttonText={cfg.buttonText as string | undefined}
          buttonUrl={cfg.buttonUrl as string | undefined}
          videoUrl={cfg.videoUrl as string | undefined}
        />
      );

    case "bento-grid": {
      const heading = cfg.heading as string | undefined;
      const layout = cfg.layout as string | undefined;
      const cells = cfg.cells as
        | { image?: string; title?: string; subtitle?: string; linkType?: string; linkTarget?: string; linkExternalUrl?: string }[]
        | undefined;
      if (!cells || cells.length === 0) return null;
      return <BentoGrid heading={heading} layout={layout} cells={cells} />;
    }

    case "custom": {
      const html = cfg.html as string;
      if (!html) return null;
      return <section className="w-full py-8" dangerouslySetInnerHTML={{ __html: html }} />;
    }

    default:
      return null;
  }
}
