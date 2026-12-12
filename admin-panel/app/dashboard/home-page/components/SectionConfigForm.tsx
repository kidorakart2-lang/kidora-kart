"use client"

import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import type { SectionConfig } from "../types"
import { LEGACY_TYPE_FAMILY } from "../constants"
import BannerConfigForm from "./BannerConfigForm"
import CategorySectionConfigForm from "./CategorySectionConfigForm"
import ProductSectionConfigForm from "./ProductSectionConfigForm"
import ReelsConfigForm from "./ReelsConfigForm"
import ImageSectionConfigForm from "./ImageSectionConfigForm"
import VideoConfigForm from "./VideoConfigForm"
import BentoGridConfigForm from "./BentoGridConfigForm"
import ShopByPriceConfigForm from "./ShopByPriceConfigForm"

interface Props {
  type: string
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

export default function SectionConfigForm({ type, config, onChange }: Props) {
  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })

  // Old saved types use the form of the family they now belong to.
  const family = LEGACY_TYPE_FAMILY[type] ?? type

  switch (family) {
    case "banner-section":
      return <BannerConfigForm config={config} onChange={onChange} />

    case "category-section":
      return <CategorySectionConfigForm config={config} onChange={onChange} />

    case "product-section":
      return <ProductSectionConfigForm config={config} onChange={onChange} />

    case "reels-section":
      return <ReelsConfigForm config={config} onChange={onChange} />

    case "image-section":
      return <ImageSectionConfigForm config={config} onChange={onChange} />

    case "shop-by-price":
      return <ShopByPriceConfigForm config={config} onChange={onChange} />

    case "why-choose-us":
    case "testimonial":
    case "marquee":
    case "about-story":
    case "signature-edit":
    case "closing-cta":
      return (
        <p className="text-sm text-muted-foreground">
          This section renders content automatically. No configuration needed.
        </p>
      )

    case "video":
      return <VideoConfigForm config={config} onChange={onChange} />

    case "bento-grid":
      return <BentoGridConfigForm config={config} onChange={onChange} />

    case "custom":
      return (
        <div className="space-y-2">
          <Label>HTML Content</Label>
          <Textarea
            value={config.html ?? ""}
            onChange={(e) => set("html", e.target.value)}
            placeholder="<div>Your custom HTML here...</div>"
            className="min-h-[200px] font-mono text-sm"
          />
        </div>
      )

    default:
      return (
        <p className="text-sm text-muted-foreground">No configuration available for this section type.</p>
      )
  }
}
