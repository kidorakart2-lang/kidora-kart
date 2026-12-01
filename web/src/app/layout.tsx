import { Lato, Playfair_Display } from "next/font/google";
import "./globals.css";
import "./themes/minimal.css";
import "./themes/brown.css";
import "./themes/monochrome.css";
import "@/index.css";
import { Client } from "@/redux/provider/Client";
import { Toaster } from "@/components/ui/sonner";
import MainLayout from "@/components/comman/MainLayout";
import Header from "@/components/comman/Header";
import Footer from "@/components/comman/Footer";
import { Suspense } from "react";
import { siteConfig, defaultMetadata, getStructuredAddress } from "@/lib/utils";
import { getLogo } from "@/lib/logo";
import { serverFetch } from "@/lib/server-fetch";
import { cacheLife, cacheTag } from "next/cache";
import { TAG_NAVIGATION, TAG_FEATURED_PRODUCTS, TAG_PRODUCTS } from "@/lib/revalidation-tags";
import ScrollToTop from "@/components/ui/scroll-to-top";
import CookieConsent from "@/components/comman/CookieConsent";
import StorefrontModals from "@/components/comman/StorefrontModals";
import ThemeColorMeta from "@/components/comman/ThemeColorMeta";
import MotionProvider from "@/components/MotionProvider";

const lato = Lato({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  adjustFontFallback: true,
  variable: "--font-lato",
});

// Elegant serif for the brand wordmark and display headings — the
// "Ratnavya" identity reads as classic jewellery, not sans-serif retail.
const playfair = Playfair_Display({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: true,
  variable: "--font-playfair",
});

export const metadata = {
  ...defaultMetadata,
  title: {
    default: `${siteConfig.name} - Fashion Jewellery`,
    // Page-level titles already include the brand. Keep this pass-through to
    // avoid duplicate suffixes such as "Product | Ratnavya | Ratnavya".
    template: `%s`,
  },
  description: siteConfig.description,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};

// Organization Schema Component
function OrganizationSchema() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Store",
    "@id": `${siteConfig.url}/#organization`,
    name: siteConfig.name,
    legalName: siteConfig.legalName,
    url: siteConfig.url,
    logo: `${siteConfig.url}/Ratnavya%20Gold%20Leaf%20Logo.webp`,
    description: siteConfig.description,
    foundingDate: siteConfig.business.foundedYear,
    priceRange: siteConfig.business.priceRange,
    telephone: siteConfig.contact.phone,
    email: siteConfig.contact.email,
    address: getStructuredAddress(),
    geo: {
      "@type": "GeoCoordinates",
      latitude: String(siteConfig.address.geo.lat),
      longitude: String(siteConfig.address.geo.lng),
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "10:00",
        closes: "20:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Saturday", "Sunday"],
        opens: "10:00",
        closes: "21:00",
      },
    ],
    sameAs: [
      siteConfig.social.facebook,
      siteConfig.social.instagram,
      siteConfig.social.twitter,
      siteConfig.social.pinterest,
      siteConfig.social.youtube,
    ],
    areaServed: {
      "@type": "City",
      name: siteConfig.address.city,
      containedIn: {
        "@type": "State",
        name: siteConfig.address.state,
        containedIn: {
          "@type": "Country",
          name: siteConfig.address.country,
        },
      },
    },
    paymentAccepted: "Cash, Credit Card, Debit Card, UPI, Net Banking",
    currenciesAccepted: "INR",
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

// Website Schema Component

// ponytail: root layout data is fetched on EVERY route — cache it with the
// same tag-based invalidation the admin panel already uses to purge it.
async function getNavigation() {
  "use cache";
  cacheLife("navigation");
  cacheTag(TAG_NAVIGATION);

  try {
    const response = await serverFetch("/api/website/nav", { timeout: 5000 });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?._status) return null;
    return data;
  } catch {
    return null;
  }
}

async function getFeaturedProducts() {
  "use cache";
  cacheLife("best-sellers");
  cacheTag(TAG_FEATURED_PRODUCTS, TAG_PRODUCTS);

  try {
    const response = await serverFetch("/api/website/product/featured-for-footer", { timeout: 5000 });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?._status) return null;
    return data._data ?? [];
  } catch {
    return null;
  }
}

// ── Data-fetching layout content ──
// Extracted into a separate async component so it can be wrapped in
// <Suspense>. Without this, the Promise.all blocks the entire page
// from rendering (Next.js 16 PPR => "blocking-route" error).

async function StorefrontHeader() {
  const [navigation, logoData] = await Promise.all([getNavigation(), getLogo()]);
  return <Header navigationData={navigation ?? { _data: [] }} logoData={logoData} />;
}

async function StorefrontFooter() {
  const featuredProducts = await getFeaturedProducts();
  return <Footer featuredProducts={featuredProducts ?? []} />;
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-IN">
      <head>
        <OrganizationSchema />
        <meta
          name="google-site-verification"
          content={siteConfig.googleVerification}
        />
        <meta name="geo.region" content={siteConfig.address.regionCode} />
        <meta name="geo.placename" content={siteConfig.address.city} />
        <meta name="geo.position" content={`${siteConfig.address.geo.lat};${siteConfig.address.geo.lng}`} />
        <meta name="ICBM" content={`${siteConfig.address.geo.lat}, ${siteConfig.address.geo.lng}`} />

        <meta name="theme-color" content={siteConfig.themeColor} />
        <meta name="msapplication-TileColor" content={siteConfig.themeColor} />
      </head>
      <body
        className={`pt-0 !mr-0 bg-background text-foreground antialiased flex flex-col ${lato.variable} ${playfair.variable}`}
      >
        <ThemeColorMeta />
        <Suspense fallback={
          <div className="flex items-center justify-center min-h-screen bg-background">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-foreground" />
          </div>
        }>
        <Client>
          <MotionProvider>
            <MainLayout
              header={<Suspense fallback={<div className="h-16" aria-hidden="true" />}><StorefrontHeader /></Suspense>}
              footer={<Suspense fallback={null}><StorefrontFooter /></Suspense>}
            >
              {children}
            </MainLayout>
            <ScrollToTop />
            <Toaster closeButton position="top-right" />
            <StorefrontModals />
            <CookieConsent />
          </MotionProvider>
        </Client>
        </Suspense>
      </body>
    </html>
  );
}
