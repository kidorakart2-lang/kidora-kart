import dynamic from "next/dynamic";

import BannerSlider from "./BannerSlider";
import { Hero } from "./DefaultBanner";
import WhyChooseUs from "./WhyChooseUs";
import ProductsTab from "./ProductsTab";
import ProductGrid from "./ProductGrid";
import ProductRail from "./ProductRail";
import { getProducts } from "@/lib/get-products";
import type { ProductData } from "@/types";
import {
  getHomeSections,
  getWebsiteBanners,
  fetchProducts,
  fetchProductsBySearch,
  fetchTestimonials,
  type HomeSection,
} from "@/lib/home-data";

const Testimonial = dynamic(() => import("./Testimonial"), {
  loading: () => <div className="h-80 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
// One component covers both the round and square category layouts.
const SubCategoryRail = dynamic(() => import("./SubCategoryRail"), {
  loading: () => <div className="h-64 bg-muted animate-pulse rounded-lg mx-4 my-6" />,
});
const CategoryCardsSection = dynamic(() => import("./CategoryCardsSection"), {
  loading: () => <div className="h-64 bg-muted animate-pulse rounded-lg mx-4 my-6" />,
});
const ShopByPrice = dynamic(() => import("./ShopByPrice"), {
  loading: () => <div className="h-80 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const PromoBannerSection = dynamic(() => import("./PromoBannerSection").then((m) => ({ default: m.PromoBannerSection })), {
  loading: () => <div className="h-[65vh] bg-muted animate-pulse mx-auto" />,
});
const VideoSection = dynamic(() => import("./VideoSection").then((m) => ({ default: m.VideoSection })), {
  loading: () => <div className="h-[65vh] bg-muted animate-pulse mx-auto" />,
});
const BentoGrid = dynamic(() => import("@/components/bento"), {
  loading: () => <div className="h-64 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const MarqueeStrip = dynamic(() => import("./MarqueeStrip"));
const ShopByCategorySection = dynamic(() => import("./ShopByCategorySection"));
const AboutStory = dynamic(() => import("./AboutStory"));
const SignatureEdit = dynamic(() => import("./SignatureEdit"));
const ClosingCta = dynamic(() => import("./ClosingCta"));



export default async function DynamicSections({
  sections: providedSections,
}: {
  sections?: HomeSection[];
} = {}) {
  const sections = providedSections ?? await getHomeSections();

  if (sections.length === 0) return null;

  // Filter out hidden sections, sort by order
  const visible = sections
    .filter((s) => !s.config?.hidden)
    .sort((a, b) => a.order - b.order);
  const firstHero = visible.find((section) => section.type === "banner");

  return (
    <>
      {visible.map((section) => (
        <DynamicSection key={section._id} section={section} leadHero={section === firstHero} />
      ))}
    </>
  );
}

// ──────────────────────────────────────
// Section renderers
// ──────────────────────────────────────

function SectionHeader({ title }: { title?: string }) {
  if (!title) return null;
  return (
    <div className="text-center py-8">
      <h2 className="text-3xl md:text-4xl fw-heading text-foreground">{title}</h2>
    </div>
  );
}

async function DynamicSection({ section, leadHero }: { section: HomeSection; leadHero: boolean }) {
  const cfg = section.config ?? {};

  switch (section.type) {
    case "banner":
      return (
        <BannerFromConfig
          selectedBannerIds={cfg.selectedBannerIds as string[] | undefined}
          bannerMode={cfg.bannerMode as "single" | "slider" | undefined}
          priority={leadHero}
        />
      );

    case "round-categories":
      return <SubCategoryRail heading={cfg.heading as string | undefined} shape="circle" />;

    case "square-categories":
      return <SubCategoryRail heading={cfg.heading as string | undefined} shape="square" />;

    case "category-grid":
      return (
        <CategoryCardsSection
          heading={cfg.heading as string | undefined}
          sourceType={cfg.categorySourceType as string | undefined}
          selectedItemIds={cfg.categorySelectedIds as string[] | undefined}
        />
      );

    case "product-slider":
    case "product-grid": {
      const source = (cfg.productSource as string) ?? "new-arrivals";
      const searchTerm = (cfg.searchTerm as string | undefined)?.trim();
      const limit = Math.min(16, Math.max(1, Number(cfg.limit) || 8));
      const heading = (cfg.heading as string) ?? "";
      const products = searchTerm
        ? await fetchProductsBySearch(searchTerm)
        : await fetchProducts(source, limit);
      if (!products || products.length === 0) return null;
      return cfg.type === "product-slider" ? (
        <ProductRail data={products} heading={heading} limit={limit} />
      ) : (
        <ProductGrid data={products} heading={heading} limit={limit} />
      );
    }

    case "products-tab": {
      const searchTerms = ((cfg.searchTerms as string) ?? "earrings,necklaces,bangles")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return <ProductsTab heading={cfg.heading as string | undefined} searchTerms={searchTerms} />;
    }

    case "shop-by-price":
      return <ShopByPrice heading={cfg.heading as string | undefined} />;

    case "why-choose-us":
      return <WhyChooseUs />;

    case "marquee":
      return <MarqueeStrip />;

    case "shop-by-category":
      return <ShopByCategorySection />;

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

    case "promo-banner": {
      const selected = cfg.selectedBannerId
        ? (await getWebsiteBanners()).find((banner) => banner._id === cfg.selectedBannerId)
        : undefined;
      if (cfg.selectedBannerId && !selected) return null;
      return (
        <PromoBannerSection
          heading={cfg.heading as string | undefined}
          buttonText={cfg.buttonText as string | undefined}
          artwork={selected ?? { image: cfg.bannerImage as string | undefined }}
          buttonUrl={selected?.link?.url || (cfg.buttonUrl as string | undefined)}
          hideTextButton={selected?.hideTextButton}
        />
      )
    }

    case "video": {
      const selected = cfg.selectedBannerId
        ? (await getWebsiteBanners()).find((banner) => banner._id === cfg.selectedBannerId)
        : undefined;
      return (
        <VideoSection
          heading={cfg.heading as string | undefined}
          subtitle={cfg.subtitle as string | undefined}
          buttonText={cfg.buttonText as string | undefined}
          buttonUrl={selected?.link?.url || (cfg.buttonUrl as string | undefined)}
          videoUrl={cfg.videoUrl as string | undefined}
        />
      )
    }

    case "bento-grid": {
      const heading = cfg.heading as string | undefined;
      const layout = cfg.layout as string | undefined;
      const cells = cfg.cells as { image?: string; title?: string; subtitle?: string; linkType?: string; linkTarget?: string; linkExternalUrl?: string }[] | undefined;
      if (!cells || cells.length === 0) return null;
      return <BentoGrid heading={heading} layout={layout} cells={cells} />;
    }

    case "custom": {
      const html = cfg.html as string;
      if (!html) return null;
      return (
        <section
          className="w-full py-8"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    default:
      return null;
  }
}

// ── Banner helper ──

async function BannerFromConfig({
  selectedBannerIds,
  bannerMode,
  priority,
}: {
  selectedBannerIds?: string[]
  bannerMode?: "single" | "slider"
  priority: boolean
}) {
  const allBanners = await getWebsiteBanners()

  const banners = selectedBannerIds && selectedBannerIds.length > 0
    ? allBanners.filter((b) => b._id && selectedBannerIds.includes(b._id))
    : allBanners.filter((banner) => !banner.placement || banner.placement === "homepage")

  // Every homepage layout uses the editorial hero, including single banners.
  return (
    <Hero>
      <BannerSlider slides={bannerMode === "single" ? banners.slice(0, 1) : banners} priority={priority} />
    </Hero>
  );
}
