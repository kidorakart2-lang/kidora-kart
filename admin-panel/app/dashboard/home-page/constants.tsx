
import {
  Grid3X3,
  ImageIcon,
  ShoppingBag,
  Sparkles,
  MessageSquareQuote,
  Film,
  Code2,
  PictureInPicture2,
  CircleDollarSign,
  Tag,
  Circle,
  Square,
} from "lucide-react"
import type { HomeSection } from "./types"

// ── Section type definitions ──

export const SECTION_TYPES = [
  {
    value: "category-section",
    label: "Category section",
    description: "Categories or subcategories, in a slider or a grid; all of them or your own picks",
    icon: Circle,
    color: "bg-emerald-100 text-emerald-700",
    defaults: {
      config: {
        heading: "Find your everyday forever",
        eyebrow: "Shop by category",
        layout: "slider",
        style: "medallion",
        source: "catalog",
        catalogLevel: "category",
      },
      title: "Category section",
    },
  },
  {
    value: "product-section",
    label: "Product section",
    description: "Products in a slider or a grid, from a category, subcategory, new arrivals or search",
    icon: ShoppingBag,
    color: "bg-amber-100 text-amber-700",
    defaults: {
      config: {
        heading: "New arrivals",
        eyebrow: "Ratnavya edit",
        layout: "slider",
        source: "new-arrivals",
        limit: "12",
      },
      title: "Product section",
    },
  },
  {
    value: "banner-section",
    label: "Banner section",
    description: "A slider of banners, or one full-width promo image",
    icon: ImageIcon,
    color: "bg-blue-100 text-blue-700",
    defaults: { config: { mode: "slider" }, title: "Banner section" },
  },
  {
    value: "reels-section",
    label: "Reels section",
    description: "Three reel links with posters; a slider on phones",
    icon: Film,
    color: "bg-orange-100 text-orange-700",
    defaults: { config: { heading: "See it in motion", eyebrow: "Ratnavya reels", items: [] }, title: "Reels section" },
  },
  {
    value: "image-section",
    label: "Image section",
    description: "One large 3:4 image, full width on phones, with an optional heading and link",
    icon: PictureInPicture2,
    color: "bg-rose-100 text-rose-700",
    defaults: { config: { image: "", heading: "", caption: "", href: "" }, title: "Image section" },
  },
  {
    value: "shop-by-price",
    label: "Shop by Price",
    description: "Four price range cards — Under ₹199, ₹200–₹499, ₹500–₹799, ₹800–₹1,499 — that open filtered listings",
    icon: CircleDollarSign,
    color: "bg-teal-100 text-teal-700",
    defaults: { config: { heading: "Shop by Price", ranges: [
      { label: "Under ₹199", min: 0, max: 199 },
      { label: "₹200 - ₹499", min: 200, max: 499 },
      { label: "₹500 - ₹799", min: 500, max: 799 },
      { label: "₹800 - ₹1,499", min: 800, max: 1499 },
        ] }, title: "Shop by Price" },
  },
  {
    value: "why-choose-us",
    label: "Why Choose Us",
    description: "Feature cards with icons",
    icon: Sparkles,
    color: "bg-indigo-100 text-indigo-700",
    defaults: { config: {}, title: "Why Choose Us" },
  },
  {
    value: "testimonial",
    label: "Testimonials",
    description: "Customer review carousel",
    icon: MessageSquareQuote,
    color: "bg-orange-100 text-orange-700",
    defaults: { config: {}, title: "Testimonials" },
  },
  {
    value: "marquee",
    label: "Brand Message Strip",
    description: "The Ratnavya promise strip between homepage sections",
    icon: Sparkles,
    color: "bg-rose-100 text-rose-700",
    defaults: { config: {}, title: "Brand Message Strip" },
  },
  {
    value: "about-story",
    label: "Our Story",
    description: "Brand story and editorial image section",
    icon: ImageIcon,
    color: "bg-violet-100 text-violet-700",
    defaults: { config: {}, title: "Our Story" },
  },
  {
    value: "signature-edit",
    label: "Signature Edit",
    description: "Featured jewellery collection displayed as a product grid",
    icon: ShoppingBag,
    color: "bg-amber-100 text-amber-700",
    defaults: { config: {}, title: "Signature Edit" },
  },
  {
    value: "closing-cta",
    label: "Closing Collection CTA",
    description: "Editorial call to action at the bottom of the homepage",
    icon: Tag,
    color: "bg-pink-100 text-pink-700",
    defaults: { config: {}, title: "Closing Collection CTA" },
  },
  {
    value: "bento-grid",
    label: "Bento Grid",
    description: "Curated image grid with mixed cell sizes",
    icon: Grid3X3,
    color: "bg-pink-100 text-pink-700",
    defaults: {
      config: { heading: "Featured Collection", layout: "featured-large", cells: [] },
      title: "Bento Grid",
    },
  },
  {
    value: "video",
    label: "Video",
    description: "Full-width video banner with CTA",
    icon: Film,
    color: "bg-violet-100 text-violet-700",
    defaults: { config: { heading: "New Trending Collection", subtitle: "We Believe that Good Design is Always in Season", buttonText: "Shop Now", buttonUrl: "/category/new-arrivals", videoUrl: "" }, title: "Video Section" },
  },
  {
    value: "custom",
    label: "Custom HTML",
    description: "Custom HTML content",
    icon: Code2,
    color: "bg-slate-100 text-slate-700",
    defaults: { config: { html: "" }, title: "Custom Section" },
  },
]

// Section types saved before the restructure. They still render and edit; the
// family they belong to supplies the label, icon and config form.
export const LEGACY_TYPE_FAMILY: Record<string, string> = {
  banner: "banner-section",
  "promo-banner": "banner-section",
  "round-categories": "category-section",
  "square-categories": "category-section",
  "category-grid": "category-section",
  "shop-by-category": "category-section",
  "product-slider": "product-section",
  "product-grid": "product-section",
  "products-tab": "product-section",
  reels: "reels-section",
}

export function getTypeMeta(type: string) {
  const exact = SECTION_TYPES.find((t) => t.value === type)
  if (exact) return exact
  const family = LEGACY_TYPE_FAMILY[type]
  const meta = family ? SECTION_TYPES.find((t) => t.value === family) : undefined
  return meta ? { ...meta, label: meta.label + " (old format)" } : SECTION_TYPES[0]
}

export function getSectionTitle(section: HomeSection): string {
  const meta = getTypeMeta(section.type)
  return section.config?.heading || meta.defaults.title
}

// ── Bento Grid layout patterns ──

export const BENTO_LAYOUTS = [
  {
    value: "featured-large",
    label: "Featured + Side",
    description: "One large cell left, two small cells stacked right",
    cells: 3,
    preview: (
      <div className="flex gap-1 h-12 w-full">
        <div className="flex-1 bg-pink-300 rounded" />
        <div className="flex flex-col gap-1 w-1/3">
          <div className="flex-1 bg-pink-200 rounded" />
          <div className="flex-1 bg-pink-200 rounded" />
        </div>
      </div>
    ),
  },
  {
    value: "featured-wide",
    label: "Wide Top + Bottom",
    description: "One wide cell on top, two cells below",
    cells: 3,
    preview: (
      <div className="flex flex-col gap-1 h-12 w-full">
        <div className="flex-1 bg-pink-300 rounded" />
        <div className="flex gap-1 flex-1">
          <div className="flex-1 bg-pink-200 rounded" />
          <div className="flex-1 bg-pink-200 rounded" />
        </div>
      </div>
    ),
  },
  {
    value: "two-col",
    label: "Two Columns",
    description: "Two equal columns",
    cells: 2,
    preview: (
      <div className="flex gap-1 h-12 w-full">
        <div className="flex-1 bg-pink-300 rounded" />
        <div className="flex-1 bg-pink-200 rounded" />
      </div>
    ),
  },
  {
    value: "three-col",
    label: "Three Columns",
    description: "Three equal columns",
    cells: 3,
    preview: (
      <div className="flex gap-1 h-12 w-full">
        <div className="flex-1 bg-pink-300 rounded" />
        <div className="flex-1 bg-pink-200 rounded" />
        <div className="flex-1 bg-pink-100 rounded" />
      </div>
    ),
  },
  {
    value: "four-col",
    label: "Four Grid",
    description: "2×2 grid of four cells",
    cells: 4,
    preview: (
      <div className="grid grid-cols-2 gap-1 h-12 w-full">
        <div className="bg-pink-300 rounded" />
        <div className="bg-pink-200 rounded" />
        <div className="bg-pink-200 rounded" />
        <div className="bg-pink-300 rounded" />
      </div>
    ),
  },
]

// ── Source types for bento grid cells ──

export const BENTO_SOURCE_TYPES = [
  { value: "product", label: "Product" },
  { value: "category", label: "Category" },
  { value: "subCategory", label: "Sub Category" },
  { value: "subSubCategory", label: "Sub Sub Category" },
  { value: "banner", label: "Banner" },
]

export const EMPTY_CELL = {
  image: "",
  title: "",
  subtitle: "",
  linkType: "none" as const,
  linkTarget: "",
  linkExternalUrl: "",
  sourceId: "",
  sourceType: "product",
}
