import React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ProductCard from "@/components/comman/ProductCard";
import HoverButton from "@/components/comman/HoverButton";
import { Gem, Crown, Sparkles } from "lucide-react";

import type { ProductData } from "@/types";
import { getProducts } from "@/lib/get-products";
import { getCategoryHref } from "@/lib/category-nav";
// ponytail: nav is fetched server-side with the same cache tag as the root
// layout (home-data.ts) — one API hit, shared cache.
import { getNavCategories } from "@/lib/home-data";

const TIER_COLORS = [
  "var(--brand-card-2-icon)", // earrings — wine
  "var(--brand-card-1-icon)", // necklaces — gold
  "var(--brand-card-3-icon)", // bangles — emerald
] as const;

const PRODUCT_CATEGORIES = [
  { value: "earrings", label: "Earrings", icon: Gem, color: TIER_COLORS[0] },
  { value: "necklaces", label: "Necklaces", icon: Crown, color: TIER_COLORS[1] },
  { value: "bangles", label: "Bangles", icon: Sparkles, color: TIER_COLORS[2] },
  { value: "chains", label: "Chains", icon: Crown, color: TIER_COLORS[1] },
  { value: "pendants", label: "Pendants", icon: Gem, color: TIER_COLORS[0] },
  { value: "rings", label: "Rings", icon: Sparkles, color: TIER_COLORS[2] },
];

export default async function ProductsTab({
  heading = "Our Jewellery Collection",
  searchTerms,
}: {
  heading?: string;
  searchTerms?: string[];
}) {
  const terms = searchTerms?.length ? searchTerms : PRODUCT_CATEGORIES.map((item) => item.value);
  const [categories, tabItems] = await Promise.all([
    getNavCategories(),
    Promise.all(terms.map((term) => {
        const value = term.toLowerCase().trim().replace(/\s+/g, "-");
        const category = PRODUCT_CATEGORIES.find((item) => item.value === value)
          ?? { value, label: term.trim(), icon: Gem, color: TIER_COLORS[0] };
        return getProducts(term.trim()).then((data) => ({ ...category, data }));
      })),
  ]);

  return (
    <section className="relative overflow-hidden bg-white py-10 lg:py-12">
      <div className="section-container relative z-10">
        <div className="mb-6 text-center lg:mb-8">
          <p className="eyebrow mb-3">
            <span className="mr-2">✦</span>
            The full collection
          </p>
          <h2 className="display-heading text-3xl sm:text-4xl lg:text-[2.75rem]">
            {heading}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-[var(--brand-ink)]/70 sm:text-sm">
            Exquisite, everyday jewellery crafted to add a little sparkle to
            every occasion.
          </p>
        </div>

        <Tabs defaultValue={tabItems[0].value} className="w-full">
          <div className="mb-5 flex justify-center lg:mb-6">
            <TabsList className="tab-pill-track max-w-full flex-wrap gap-1.5">
              {tabItems.map((tab) => {
                const Icon = tab.icon;
                return (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className="tab-pill"
                  >
                    <Icon className="h-3.5 w-3.5 md:mr-1.5" />
                    <span className="inline">{tab.label}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          <div className="mt-5">
            {tabItems.map((tab) => (
              <TabsContent
                key={tab.value}
                value={tab.value}
                className="m-0 animate-in fade-in-0 slide-in-from-bottom-6 duration-700"
              >
                {tab.data && tab.data.length > 0 ? (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-4">
                      {tab.data.map((product: ProductData) => (
                        <div key={product._id}>
                          <ProductCard data={product} />
                        </div>
                      ))}
                    </div>

                    <div className="mt-6 text-center">
                      <HoverButton href={getCategoryHref(categories, tab.value)} label={tab.label} color={tab.color} />
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border bg-card/50 py-10 text-center">
                    <div
                      className="inline-flex items-center justify-center w-16 h-16 rounded-full mb-4"
                      style={{ backgroundColor: "color-mix(in srgb, " + tab.color + " 10%, transparent)" }}
                    >
                      <Sparkles
                        className="w-8 h-8"
                        style={{ color: tab.color }}
                      />
                    </div>
                    <p className="text-lg fw-body text-muted-foreground">
                      No {tab.label.toLowerCase()} found at the moment.
                    </p>
                    <p className="text-sm mt-2 text-muted-foreground">
                      Check back soon for new arrivals!
                    </p>
                  </div>
                )}
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </section>
  );
}
