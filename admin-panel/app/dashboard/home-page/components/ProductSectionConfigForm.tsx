"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import ItemPicker, { type PickerItem } from "./ItemPicker"
import type { SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

type Layout = "slider" | "grid"

const SOURCES = [
  { value: "new-arrivals", label: "New arrivals" },
  { value: "best-sellers", label: "Best sellers" },
  { value: "trending-products", label: "Trending products" },
  { value: "featured", label: "Featured products" },
  { value: "category", label: "One category" },
  { value: "subcategory", label: "One subcategory" },
  { value: "search", label: "Search terms" },
]

const LAYOUTS: { value: Layout; label: string; hint: string }[] = [
  { value: "slider", label: "Slider", hint: "Cards slide sideways" },
  { value: "grid", label: "Grid", hint: "Cards stay in rows" },
]

/**
 * Product section editor. The source decides what is fetched: a catalog list, a
 * picked category or subcategory, or search terms.
 */
export default function ProductSectionConfigForm({ config, onChange }: Props) {
  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })
  const layout = (config.layout as Layout) || "slider"
  const source = (config.source as string) || "new-arrivals"
  const usesPicker = source === "category" || source === "subcategory"
  const pickerEndpoint =
    source === "subcategory" ? "/api/admin/subcategory/view" : "/api/admin/category/view"

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Heading</Label>
        <Input
          value={config.heading ?? ""}
          onChange={(e) => set("heading", e.target.value)}
          placeholder="e.g. New arrivals"
        />
      </div>

      <div className="space-y-2">
        <Label>Small label above the heading</Label>
        <Input
          value={config.eyebrow ?? ""}
          onChange={(e) => set("eyebrow", e.target.value)}
          placeholder="e.g. Ratnavya edit"
        />
      </div>

      <div className="space-y-2">
        <Label>Layout</Label>
        <div className="flex gap-2">
          {LAYOUTS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => set("layout", option.value)}
              className={`flex-1 rounded-lg border p-2 text-left text-xs transition-all cursor-pointer ${
                layout === option.value
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "border-border hover:border-muted-foreground/30"
              }`}
            >
              <span className="block font-medium">{option.label}</span>
              <span className="text-muted-foreground">{option.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Where the products come from</Label>
        <Select
          value={source}
          onValueChange={(value) =>
            onChange({ ...config, source: value, categorySlug: "", searchTerms: "" })
          }
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCES.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {usesPicker && (
        <ItemPicker
          key={source}
          endpointUrl={pickerEndpoint}
          searchPlaceholder={source === "subcategory" ? "Search subcategories..." : "Search categories..."}
          selectedIds={
            config.pickedSlug
              ? [String(config.pickedSlug)]
              : config.categorySlug
                ? [String(config.categorySlug)]
                : []
          }
          onSelectionChange={(ids, selected) => {
            // The website reads a slug, so save the slug, not the row id.
            const slug = ids.length > 0 ? (selected[0]?.slug as string) || "" : ""
            onChange({
              ...config,
              categorySlug: slug,
              pickedSlug: slug,
              viewAllHref: slug ? `/category/${slug}` : "",
            })
          }}
          mode="single"
        />
      )}

      {source === "search" && (
        <div className="space-y-2">
          <Label>Search terms (comma separated)</Label>
          <Input
            value={config.searchTerms ?? ""}
            onChange={(e) => set("searchTerms", e.target.value)}
            placeholder="e.g. necklace, earrings, bracelet"
          />
          <p className="text-xs text-muted-foreground">
            Products from each term are mixed, so one term cannot fill the whole section.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label>How many products (1 to 16)</Label>
        <Input
          type="number"
          min={1}
          max={16}
          value={config.limit ?? "12"}
          onChange={(e) => set("limit", e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label>View all link</Label>
        <Input
          value={(config.viewAllHref as string) ?? ""}
          onChange={(e) => set("viewAllHref", e.target.value)}
          placeholder="/category/necklaces"
        />
      </div>
    </div>
  )
}
