"use client"

import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import type { Banner } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { X, Monitor, Tablet, Smartphone, ImageIcon, LayoutGrid, ShoppingBag, Film, Code2 } from "lucide-react"
import type { SectionConfig, HomeSection } from "../types"
import { reelMedia, safeReelUrl } from "@reels"
import { normalizeHomeSection } from "@homepage"
import { getTypeMeta, getSectionTitle, BENTO_LAYOUTS, LEGACY_TYPE_FAMILY } from "../constants"

// ── Home Page Preview ──

export function PreviewDialog({
  open,
  onClose,
  sections,
  device,
  onDeviceChange,
}: {
  open: boolean
  onClose: () => void
  sections: HomeSection[]
  device: "desktop" | "tablet" | "mobile"
  onDeviceChange: (d: "desktop" | "tablet" | "mobile") => void
}) {
  const visible = sections.map((section, order) => ({ ...section, ...normalizeHomeSection(section.type, section.config), order }))
    .filter((s) => !s.config?.hidden)
    .sort((a, b) => a.order - b.order)

  if (!open) return null

  const deviceWidths = {
    desktop: "max-w-5xl",
    tablet: "max-w-lg",
    mobile: "max-w-xs",
  }

  const deviceFrames = {
    desktop: "rounded-none",
    tablet: "rounded-2xl",
    mobile: "rounded-3xl",
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex flex-col">
      <div className="flex items-center justify-between px-6 py-3 bg-background border-b shrink-0">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">Home Page Preview</h2>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
            {visible.length} section{visible.length !== 1 ? "s" : ""}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-muted rounded-lg p-0.5">
            {(
              [
                { key: "desktop" as const, icon: Monitor, label: "Desktop" },
                { key: "tablet" as const, icon: Tablet, label: "Tablet" },
                { key: "mobile" as const, icon: Smartphone, label: "Mobile" },
              ] as const
            ).map(({ key, icon: DevIcon, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => onDeviceChange(key)}
                className={`p-2 rounded-md transition-all cursor-pointer ${
                  device === key
                    ? "bg-background shadow-sm text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={label}
              >
                <DevIcon className="h-4 w-4" />
              </button>
            ))}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-muted p-4 md:p-8">
        <div
          className={`mx-auto bg-background ${deviceWidths[device]} ${deviceFrames[device]} shadow-xl overflow-hidden transition-all duration-300 min-h-[600px]`}
        >
          {visible.length > 0 ? (
            <div className="divide-y divide-border">
              {visible.map((section, i) => (
                <PreviewSectionCard key={section._id} section={section} index={i} />
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-64 text-muted-foreground">
              <div className="text-center">
                <LayoutGrid className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p>No visible sections to preview</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Section preview card ──

function PreviewSectionCard({
  section,
  index,
}: {
  section: HomeSection
  index: number
}) {
  const meta = getTypeMeta(section.type)
  const Icon = meta.icon
  const title = getSectionTitle(section)
  const cfg = section.config ?? ({} as SectionConfig)

  return (
    <div className="group">
      <div className="flex items-center gap-2 px-4 py-1.5 bg-muted border-b border-border">
        <span className="text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
          #{index + 1}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium ${meta.color}`}>
          <Icon className="h-3 w-3" />
          {meta.label}
        </span>
        <span className="text-[10px] text-muted-foreground truncate flex-1">{title}</span>
        {cfg?.hidden && (
          <span className="text-[10px] text-muted-foreground bg-amber-50 px-1.5 py-0.5 rounded">
            Hidden
          </span>
        )}
      </div>

      <div className="p-4 bg-background">
        <SectionPreviewContent type={section.type} config={cfg} />
      </div>
    </div>
  )
}

// ── Promo Banner Preview ──

function PromoBannerPreview({ config }: { config: SectionConfig }) {
  const [resolvedImage, setResolvedImage] = useState<string | undefined>(config.bannerImage)
  const [loading, setLoading] = useState(false)
  const [fetchError, setFetchError] = useState(false)

  useEffect(() => {
    if (config.bannerImage) {
      setResolvedImage(config.bannerImage)
      setFetchError(false)
      return
    }
    if (config.selectedBannerId) {
      setLoading(true)
      setFetchError(false)
      api
        .postRaw<{ _data: Banner[] }>("/api/admin/banner/view", { limit: 100 })
        .then((res) => {
          const found = (res._data ?? []).find((b: Banner) => b._id === config.selectedBannerId)
          if (found?.image) {
            setResolvedImage(found.image)
            setFetchError(false)
          } else {
            setFetchError(true)
          }
        })
        .catch(() => {
          setFetchError(true)
        })
        .finally(() => setLoading(false))
    }
  }, [config.bannerImage, config.selectedBannerId])

  const hasNoSelection = !config.selectedBannerId && !config.bannerImage

  if (hasNoSelection) {
    return (
      <div className="rounded-lg p-6 flex flex-col items-center justify-center bg-muted border-2 border-dashed border-border">
        <ImageIcon className="h-6 w-6 mb-2 text-muted-foreground/40" />
        <p className="text-sm font-medium text-muted-foreground/60">No banner selected</p>
        <p className="text-[10px] text-muted-foreground/40 mt-0.5">Choose a banner in the config</p>
      </div>
    )
  }

  return (
    <div
      className="rounded-lg p-6 flex flex-col items-center justify-center text-background relative overflow-hidden"
      style={{
        background: resolvedImage
          ? `linear-gradient(rgba(0,0,0,0.4), rgba(0,0,0,0.4)), url(${resolvedImage}) center/cover`
          : undefined,
      }}
    >
      {!resolvedImage && !loading && !fetchError && (
        <div className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-sky-500" />
      )}
      {loading && (
        <div className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-sky-500 flex items-center justify-center">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-background/30 border-t-background" />
        </div>
      )}
      {fetchError && (
        <div className="absolute inset-0 bg-gradient-to-r from-rose-500 to-pink-500" />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,rgba(255,255,255,0.2),transparent_60%)]" />
      {loading ? null : fetchError ? (
        <div className="relative z-10 text-center">
          <ImageIcon className="h-6 w-6 mb-2 mx-auto" />
          <p className="text-sm font-semibold">{config.heading || "Promo Banner"}</p>
          <p className="text-[10px] text-rose-200 mt-1">Could not load banner image — check banner still exists</p>
        </div>
      ) : (
        <>
          <ImageIcon className="h-6 w-6 mb-2 relative z-10" />
          <p className="text-sm font-semibold relative z-10">
            {config.heading || "Promo Banner"}
          </p>
          {config.subtitle && (
            <p className="text-xs text-background/70 mt-1 relative z-10">{config.subtitle}</p>
          )}
          {config.buttonText && (
            <div className="mt-2 px-4 py-1 bg-background/20 backdrop-blur-sm rounded-full text-xs font-medium relative z-10">
              {config.buttonText}
            </div>
          )}
          {resolvedImage ? (
            <p className="text-[10px] text-background/50 mt-2 relative z-10">Banner image loaded</p>
          ) : null}
        </>
      )}
    </div>
  )
}

// ── Section visual content preview ──

function SectionPreviewContent({
  type,
  config,
}: {
  type: string
  config: SectionConfig
}) {
  const family = LEGACY_TYPE_FAMILY[type] ?? type

  switch (family) {
    case "banner-section": {
      const bannerMode = (config.mode as string) || config.bannerMode || "slider"
      const selectedIds = config.selectedBannerIds || []
      return (
        <div className="rounded-lg h-36 flex items-center justify-center relative overflow-hidden bg-gradient-to-r from-blue-500 to-blue-600">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(255,255,255,0.15),transparent_60%)]" />
          <div className="text-center text-background relative z-10">
            {selectedIds.length > 0 ? (
              <>
                <LayoutGrid className="h-5 w-5 mx-auto mb-1" />
                <p className="text-sm font-semibold tracking-tight">
                  {bannerMode === "slider" ? "Banner Slider" : "Single Banner"}
                </p>
                <p className="text-xs text-background/70 mt-1">
                  {selectedIds.length} banner{selectedIds.length > 1 ? "s" : ""} selected
                </p>
              </>
            ) : (
              <>
                <ImageIcon className="h-6 w-6 mx-auto mb-1 opacity-80" />
                <p className="text-sm font-semibold tracking-tight">
                  {bannerMode === "slider" ? "Banner Slider" : "Single Banner"}
                </p>
                <p className="text-xs text-background/70 mt-1">No banners selected yet</p>
              </>
            )}
          </div>
        </div>
      )
    }

    case "category-section": {
      const style = (config.style as string) || (type === "square-categories" ? "tile" : type === "category-grid" ? "card" : "medallion")
      const picked = (config.categoryItems as { name?: string }[] | undefined) ?? []
      const layout = (config.layout as string) || "slider"
      const source = (config.source as string) || (type === "category-grid" ? "custom" : "catalog")
      const count = picked.length || 4
      return (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-[9px] uppercase tracking-[0.18em] text-emerald-700">
                {config.eyebrow || "Shop by category"}
              </p>
              <p className="display-heading text-lg text-foreground">
                {config.heading || "Find your everyday forever"}
              </p>
            </div>
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground">View all</span>
          </div>
          {style === "card" ? (
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex h-24 items-center justify-center rounded-md bg-gradient-to-br from-purple-400 to-pink-500 p-1 text-center text-[10px] text-white">
                  {picked[i]?.name || "Category"}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex justify-center gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`h-12 w-12 bg-gradient-to-br from-emerald-100 to-emerald-200 ring-2 ring-emerald-100 ${
                      style === "medallion" ? "rounded-full" : "rounded-lg"
                    }`}
                  />
                  <span className="text-[10px] text-muted-foreground">
                    {picked[i]?.name || "Category"}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[10px] text-muted-foreground">
            {layout === "grid" ? "Grid" : "Slider"} · {source === "custom" ? `${count} picked` : "From the catalog"}
          </p>
        </div>
      )
    }

    case "product-section": {
      const layout = (config.layout as string) || (type === "product-grid" || type === "products-tab" ? "grid" : "slider")
      const source = (config.source as string) || config.productSource || "new-arrivals"
      return (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-[9px] uppercase tracking-[0.18em] text-amber-800">Ratnavya edit</p>
              <p className="display-heading text-lg text-foreground">{config.heading || "Shop the collection"}</p>
            </div>
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground">View all</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="min-w-0 overflow-hidden rounded-md border bg-white">
                <div className="aspect-[4/5] bg-[#f4eee8] flex items-center justify-center">
                  <ShoppingBag className="h-6 w-6 text-amber-800/40" />
                </div>
                <div className="space-y-1.5 p-2">
                  <div className="h-2 bg-muted rounded w-4/5" />
                  <div className="h-2 bg-muted rounded w-2/5" />
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground">
            {layout === "grid" ? "Grid" : "Slider"} · Source: {source.replace(/-/g, " ")}
            {config.categorySlug ? ` (${config.categorySlug})` : ""} · Limit: {config.limit || "12"}
          </p>
        </div>
      )
    }

    case "image-section":
      return (
        <div className="space-y-2">
          <div className="mx-auto aspect-[3/4] w-full max-w-[180px] overflow-hidden rounded-lg bg-[#f4eee8]">
            {config.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={config.image as string} alt={config.alt || "Section image"} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <ImageIcon className="h-6 w-6" />
              </div>
            )}
          </div>
          <div className="text-center">
            <p className="display-heading text-base text-foreground">
              {config.heading || "Image section"}
            </p>
            {config.caption && <p className="text-[10px] text-muted-foreground">{config.caption}</p>}
            {config.href && (
              <p className="mt-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                {config.linkLabel || "Discover"}
              </p>
            )}
          </div>
        </div>
      )

    case "shop-by-price": {
      const saved = (config.ranges as { label?: string }[] | undefined) ?? []
      const ranges = saved.length > 0 ? saved.map((r) => r.label || "") : ["Under ₹199", "₹200 - ₹499", "₹500 - ₹799", "₹800 - ₹1,499"]
      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ranges
            .slice(0, 4)
            .map((range, i) => (
              <div
                key={range + i}
                className="h-16 bg-gradient-to-br from-teal-50 to-teal-100 rounded-lg border border-teal-200 flex items-center justify-center text-xs font-medium text-teal-700"
              >
                {range}
              </div>
            ))}
        </div>
      )
    }

    case "why-choose-us":
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: "\u{1f6e1}\u{fe0f}", label: "Quality" },
              { icon: "\u{1f69a}", label: "Free Shipping" },
              { icon: "\u{1f4af}", label: "100% Original" },
            ].map((f) => (
              <div
                key={f.label}
                className="text-center p-3 bg-gradient-to-b from-indigo-50 to-white rounded-lg border border-indigo-100"
              >
                <div className="text-xl mb-1">{f.icon}</div>
                <p className="text-[10px] font-medium text-indigo-700">{f.label}</p>
              </div>
            ))}
          </div>
        </div>
      )

    case "marquee":
      return <div className="overflow-hidden border-y border-amber-800/20 bg-[#f7f1ea] py-3 text-center text-xs uppercase tracking-[0.18em] text-[#4b3147]">Thoughtful details · Everyday elegance · Made for your moments</div>

    case "shop-by-category":
      return <div className="rounded-md border bg-[#fbf8f4] px-4 py-6 text-center"><p className="text-[9px] uppercase tracking-[0.18em] text-amber-800">Shop by category</p><p className="display-heading mt-1 text-xl">Find Your Everyday Forever</p><div className="mx-auto mt-4 grid max-w-xl grid-cols-4 gap-3">{[1, 2, 3, 4].map((item) => <div key={item} className="aspect-square rounded-full border border-amber-800/20 bg-[#eee3d8]" />)}</div></div>

    case "about-story":
      return <div className="grid overflow-hidden rounded-md border bg-[#fbf8f4] sm:grid-cols-2"><div className="aspect-[4/3] bg-[#e9ddd2]" /><div className="flex flex-col justify-center p-5"><p className="text-[9px] uppercase tracking-[0.18em] text-amber-800">The Ratnavya story</p><p className="display-heading mt-2 text-xl">Jewellery for the moments that matter</p><div className="mt-3 h-2 w-full rounded bg-muted" /><div className="mt-2 h-2 w-4/5 rounded bg-muted" /></div></div>

    case "signature-edit":
      return <div className="rounded-md border bg-[#fbf8f4] p-4 text-center"><p className="text-[9px] uppercase tracking-[0.18em] text-amber-800">Signature edit</p><p className="display-heading mt-1 text-xl">The pieces we return to</p><div className="mx-auto mt-4 grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-4">{[1, 2, 3, 4].map((item) => <div key={item} className="aspect-[4/5] rounded border bg-[#eee3d8]" />)}</div></div>

    case "closing-cta":
      return <div className="rounded-md bg-[#4b3147] px-4 py-8 text-center text-[#fbf8f4]"><p className="text-[9px] uppercase tracking-[0.18em] text-amber-200">A little something to keep</p><p className="display-heading mt-1 text-xl">Find the piece that feels like you</p><span className="mt-3 inline-block border-b border-amber-200 pb-1 text-[9px] uppercase tracking-wider">Explore the collection</span></div>

    case "testimonial":
      return (
        <div className="space-y-3">
          <div className="flex gap-3 justify-center">
            {[1, 2, 3].map((i) => (
              <div key={i} className="w-32 p-3 rounded-lg bg-gradient-to-b from-orange-50 to-white border border-orange-100 text-center">
                <div className="w-8 h-8 rounded-full bg-orange-200 mx-auto mb-2 flex items-center justify-center text-xs font-bold text-orange-600">
                  {["SK", "AP", "MR"][i - 1]}
                </div>
                <div className="h-1.5 bg-orange-100 rounded w-3/4 mx-auto mb-1" />
                <div className="h-1.5 bg-orange-100 rounded w-1/2 mx-auto" />
              </div>
            ))}
          </div>
        </div>
      )

    case "bento-grid": {
      const layout = (config.layout as string) || "featured-large"
      const cells = (config.cells as { image?: string; title?: string; subtitle?: string }[] | undefined) ?? []
      const layoutMeta = BENTO_LAYOUTS.find((l) => l.value === layout)

      const cellBox = (i: number, className = "") => {
        const cell = cells[i]
        return (
          <div
            key={i}
            className={`relative rounded-lg bg-card border border-border overflow-hidden ${className}`}
          >
            {cell?.image ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cell.image}
                  alt={cell.title || ""}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-background/60 via-transparent to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-2">
                  {cell.title && (
                    <p className="text-[9px] font-semibold text-foreground truncate">{cell.title}</p>
                  )}
                  {cell.subtitle && (
                    <p className="text-[7px] text-muted-foreground truncate">{cell.subtitle}</p>
                  )}
                </div>
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-muted">
                {cell?.title ? (
                  <span className="text-[9px] text-muted-foreground font-medium truncate px-1">
                    {cell.title}
                  </span>
                ) : (
                  <ImageIcon className="h-4 w-4 text-muted-foreground/40" />
                )}
              </div>
            )}
          </div>
        )
      }

      const grid =
        layout === "featured-large" ? (
          <div className="grid grid-cols-3 gap-1.5 h-[120px]">
            {cellBox(0, "col-span-2 row-span-2")}
            {cellBox(1)}
            {cellBox(2)}
          </div>
        ) : layout === "featured-wide" ? (
          <div className="grid grid-cols-2 gap-1.5">
            {cellBox(0, "col-span-2 h-16")}
            <div className="grid grid-cols-2 gap-1.5">
              {cellBox(1, "h-16")}
              {cellBox(2, "h-16")}
            </div>
          </div>
        ) : layout === "two-col" ? (
          <div className="grid grid-cols-2 gap-1.5 h-[100px]">
            {cellBox(0)}
            {cellBox(1)}
          </div>
        ) : layout === "three-col" ? (
          <div className="grid grid-cols-3 gap-1.5 h-[80px]">
            {cellBox(0)}
            {cellBox(1)}
            {cellBox(2)}
          </div>
        ) : layout === "four-col" ? (
          <div className="grid grid-cols-2 gap-1.5 h-[100px]">
            {Array.from({ length: 4 }, (_, i) => cellBox(i, "h-full"))}
          </div>
        ) : (
          <div className="flex gap-1.5">
            {layoutMeta &&
              Array.from({ length: layoutMeta.cells }, (_, i) => cellBox(i, "flex-1 h-12"))}
          </div>
        )

      return (
        <div className="space-y-2">
          {config.heading && (
            <p className="text-sm font-medium text-foreground">{config.heading}</p>
          )}
          {grid}
          <p className="text-[10px] text-muted-foreground">
            Layout: {layoutMeta?.label || layout} · {cells.filter(c => c.image).length}/{cells.length} cells with images
          </p>
        </div>
      )
    }

    case "promo-banner":
      return <PromoBannerPreview config={config} />

    case "video":
      return (
        <div className="bg-gradient-to-r from-violet-500 to-purple-600 rounded-lg p-6 flex flex-col items-center justify-center text-background relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,rgba(255,255,255,0.2),transparent_60%)]" />
          <Film className="h-6 w-6 mb-2 relative z-10" />
          <p className="text-sm font-semibold relative z-10">
            {config.heading || "Video Section"}
          </p>
          {config.subtitle && (
            <p className="text-xs text-background/70 mt-1 relative z-10">{config.subtitle}</p>
          )}
          {config.buttonText && (
            <div className="mt-2 px-4 py-1 bg-background/20 backdrop-blur-sm rounded-full text-xs font-medium relative z-10">
              {config.buttonText}
            </div>
          )}
          {config.videoUrl && (
            <p className="text-[10px] text-background/50 mt-2 relative z-10 truncate max-w-full">
              Video: {config.videoUrl}
            </p>
          )}
        </div>
      )

    case "reels-section": {
      const reels = (config.items ?? []).filter((item) => item?.href || item?.poster || item?.videoUrl).slice(0, 3)
      return (
        <div className="space-y-3">
          <div>
            <p className="text-[9px] uppercase tracking-[0.18em] text-amber-800">
              {config.eyebrow || "Ratnavya reels"}
            </p>
            <p className="display-heading text-lg text-foreground">
              {config.heading || "See it in motion"}
            </p>
          </div>
          {reels.length ? <div className="mx-auto flex max-w-lg gap-2">
            {reels.map((item, index) => {
              const media = reelMedia(item)
              const poster = safeReelUrl(item.poster) || (media?.kind === "youtube" ? media.poster : undefined)
              return <figure key={index} className="min-w-0 max-w-40 flex-1">
                <div className="aspect-[9/16] overflow-hidden rounded-lg border bg-[#2a1a27]">
                  {poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={poster} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="grid h-full place-content-center gap-1 px-1 text-center text-[10px] text-white/80">
                      <Film className="mx-auto size-4" aria-hidden="true" />
                      {media?.kind === "instagram" ? "Instagram cover" : media?.kind === "video" ? "Video first frame" : "Reel"}
                    </div>
                  )}
                </div>
                {item.title && <figcaption className="mt-1 truncate text-xs">{item.title}</figcaption>}
              </figure>
            })}
          </div> : <p className="text-xs text-muted-foreground">No reels added yet</p>}
        </div>
      )
    }

    case "custom":
      return (
        <div className="border-2 border-dashed border-border rounded-lg p-4 text-center">
          <Code2 className="h-6 w-6 mx-auto mb-1 text-muted" />
          <p className="text-xs text-muted-foreground">Custom HTML Section</p>
          {config.html && (
            <div className="mt-2 max-h-16 overflow-hidden relative">
              <div className="text-[10px] text-muted-foreground font-mono bg-muted rounded p-2 text-left line-clamp-3">
                {config.html.slice(0, 200)}
              </div>
            </div>
          )}
        </div>
      )

    default:
      return (
        <div className="h-16 bg-muted rounded-lg flex items-center justify-center text-xs text-muted-foreground">
          Preview not available
        </div>
      )
  }
}
