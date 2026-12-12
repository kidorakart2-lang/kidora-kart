import dynamic from "next/dynamic";
import { Suspense } from "react";
import DefaultBanner from "./(sections)/DefaultBanner";
import DynamicSections from "./(sections)/DynamicSections";
import CategorySection from "./(sections)/CategorySection";
import ProductSection from "./(sections)/ProductSection";
import { siteConfig } from "@/lib/utils";
import { cacheLife, cacheTag } from "next/cache";
import { Skeleton } from "@/components/ui/skeleton";
import { serverFetch } from "@/lib/server-fetch";
import { getHomeSections, getNavCategories } from "@/lib/home-data";
import { TAG_HOMEPAGE, TAG_TESTIMONIALS } from "@/lib/revalidation-tags";

const Testimonial = dynamic(() => import("./(sections)/Testimonial"), {
  loading: () => <div className="h-80 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const ShopByPrice = dynamic(() => import("./(sections)/ShopByPrice"), {
  loading: () => <div className="h-48 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const WhyChooseUs = dynamic(() => import("./(sections)/WhyChooseUs"), {
  loading: () => <div className="h-48 bg-muted animate-pulse rounded-lg mx-4 my-8" />,
});
const ClosingCta = dynamic(() => import("./(sections)/ClosingCta"));

export const metadata = {
  title: `${siteConfig.name} | Fashion Jewellery for Everyday & Occasion Wear`,
  description: "Shop Ratnavya fashion jewellery, including earrings, necklaces, rings, bangles and occasion sets for everyday wear, celebrations and gifting.",
  openGraph: {
    title: `${siteConfig.name} in ${siteConfig.address.city} | Best Jewellery Store`,
    description: `Discover the finest collection of jewellery at ${siteConfig.name}, the leading jewellery store in ${siteConfig.address.city}. Shop fashion earrings, necklaces, bangles and occasion jewellery.`,
    url: siteConfig.url,
    siteName: siteConfig.name,
    images: [
      {
        url: `${siteConfig.url}/og-image.jpg`,
        width: 1200,
        height: 630,
        alt: "Best Jewellery Collection in Jodhpur - " + siteConfig.name,
      },
    ],
    locale: "en_IN",
    type: "website",
    address: {
      streetAddress: siteConfig.address.street,
      addressLocality: siteConfig.address.city,
      addressRegion: siteConfig.address.state,
      postalCode: siteConfig.address.postalCode,
      addressCountry: "IN",
    },
    phone: siteConfig.contact.phone,
    email: siteConfig.contact.email,
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} in ${siteConfig.address.city} | Best Jewellery Store`,
    description: `Explore our exclusive collection of jewellery in ${siteConfig.address.city}. Best prices & latest designs at ${siteConfig.name}. Visit us today!`,
    images: [`${siteConfig.url}/og-image.jpg`],
  },
  alternates: {
    canonical: siteConfig.url,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: siteConfig.googleVerification,
  },
};

// Structured Data for Local Business
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Store",
  name: siteConfig.name,
  image: `${siteConfig.url}/og-image.jpg`,
  description: `Best ${siteConfig.name} in ${siteConfig.address.city} offering a wide range of earrings, necklaces, rings, bangles and bridal sets. Visit our store in ${siteConfig.address.city} for the finest jewellery.`,
  url: siteConfig.url,
  telephone: siteConfig.contact.phone,
  address: {
    "@type": "PostalAddress",
    streetAddress: siteConfig.address.street,
    addressLocality: siteConfig.address.city,
    addressRegion: siteConfig.address.state,
    postalCode: siteConfig.address.postalCode,
    addressCountry: "IN",
  },
  geo: {
    "@type": "GeoCoordinates",
    latitude: "26.2389",
    longitude: "73.0243",
  },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ],
    opens: "10:00",
    closes: "21:00",
  },
  priceRange: siteConfig.business.priceRange,
  sameAs: [
    siteConfig.social.facebook,
    siteConfig.social.instagram,
    siteConfig.address.googleMapsUrl,
  ],
};

async function GetTestimonials() {
  "use cache";
  cacheLife("testimonials");
  cacheTag(TAG_TESTIMONIALS, TAG_HOMEPAGE);

  try {
    const response = await serverFetch("/api/website/testimonial", { timeout: 5000 });
    const data = await response.json();
    return data._data;
  } catch {
    return null;
  }
}

// ── PPR-compatible wrapper components ───────────────────────────────
// Each component fetches its own data inside a Suspense boundary so the
// static page shell can render immediately while dynamic sections stream in.

async function TestimonialSection() {
  const data = await GetTestimonials();
  return <Testimonial data={data} />;
}

function CategoryRailSkeleton() {
  return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <Skeleton className="mb-6 h-7 w-48" />
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    </section>
  );
}

/** Rails built from the real categories, so every rail has products. */
async function CategoryRails({ from, to }: { from: number; to: number }) {
  const categories = await getNavCategories();
  const picks = categories.slice(from, to).flatMap((cat) => (cat?.slug ? [cat] : []));
  if (!picks.length) return null;

  return (
    <>
      {picks.map((cat) => (
        <ProductSection
          key={cat._id ?? cat.slug}
          heading={cat.name ?? cat.slug}
          source="category"
          categorySlug={cat.slug}
          layout="slider"
          limit={12}
        />
      ))}
    </>
  );
}

// ── Skeleton fallbacks for dynamic sections ──────────────────────────

function TestimonialSkeleton() {
  return (
    <section className="relative mx-auto w-full overflow-hidden py-10 lg:py-16 bg-section-subtle">
      <div className="section-container">
        <div className="text-center mb-12">
          <Skeleton className="h-6 w-32 mx-auto mb-4" />
          <Skeleton className="h-10 w-80 mx-auto" />
        </div>
        <div className="h-80 bg-muted animate-pulse rounded-xl mx-4" />
      </div>
    </section>
  );
}

// ── Default fallback layout — renders immediately as static shell ──
// Renders all hardcoded sections. Data-heavy sections are inside Suspense
// boundaries so they stream in as cached data resolves.
// When dynamic sections are NOT configured, this is the final layout.
// When they ARE configured, this gets replaced by DynamicSections via streaming.

function DefaultLayoutSections() {
  return (
    <>
      {/* Product-first flow: categories → hero banner → category product rails
          with the price bands in the middle, then trust, voices and CTA. */}
      <CategorySection layout="slider" style="medallion" source="catalog" catalogLevel="category" />

      <DefaultBanner />

      <Suspense fallback={<CategoryRailSkeleton />}>
        <CategoryRails from={0} to={2} />
      </Suspense>

      <ShopByPrice />

      <Suspense fallback={<CategoryRailSkeleton />}>
        <CategoryRails from={2} to={4} />
      </Suspense>

      <WhyChooseUs />

      <Suspense fallback={<TestimonialSkeleton />}>
        <TestimonialSection />
      </Suspense>

      <ClosingCta />
    </>
  );
}

// ── Streaming layout router ────────────────────────────────────────
// Home reads the configured sections first and falls back to the designed
// editorial layout when the API has no usable configuration.

// ── Home page ────────────────────────────────────────────────────────
// The page renders the configured homepage; its designed default remains the
// fallback for API errors or an empty configuration.

function WebsiteSchema() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteConfig.url}/#website`,
    url: siteConfig.url,
    name: siteConfig.name,
    description: siteConfig.description,
    publisher: {
      "@id": `${siteConfig.url}/#organization`,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteConfig.url}/category/shop-by-category?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}


export default async function Home() {
  const sections = await getHomeSections();
  const visibleSections = sections.filter((section) => !section.config?.hidden);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <WebsiteSchema />
      {visibleSections.length > 0 ? (
        <DynamicSections sections={visibleSections} />
      ) : (
        <DefaultLayoutSections />
      )}
    </>
  );
}
