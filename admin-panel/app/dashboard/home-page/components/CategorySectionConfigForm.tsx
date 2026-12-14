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
type Style = "medallion" | "tile" | "card"

const LAYOUTS: { value: Layout; label: string; hint: string }[] = [
  { value: "slider", label: "Slider", hint: "Cards slide sideways" },
  { value: "grid", label: "Grid", hint: "Cards stay in rows" },
]

const STYLES: { value: Style; label: string }[] = [
  { value: "medallion", label: "Round medallion with the name below" },
  { value: "tile", label: "Square picture with the name on it" },
  { value: "card", label: "Tall picture card with a Shop now button" },
]

type PickedItem = { _id: string; name: string; image?: string; slug?: string }

export default function CategorySectionConfigForm({ config, onChange }: Props) {
  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })
  const layout = (config.layout as Layout) || "slider"
  const style = (config.style as Style) || "medallion"
  const source = (config.source as "catalog" | "custom") || "catalog"
  const catalogLevel = (config.catalogLevel as "category" | "subcategory") || "category"
  const picked = (config.categoryItems ?? config.picked ?? []) as PickedItem[]
  const selectedIds = config.categorySelectedIds ?? picked.map((item) => item._id).filter(Boolean)

  // Save the ids and the picked rows together in one change. Two separate
  // callbacks used to overwrite each other, so a click never looked selected.
  const handleSelection = (ids: string[], catalogItems: PickerItem[]) => {
    const items: PickedItem[] = ids.map((id) => {
      const catalog = catalogItems.find((item) => String(item._id) === id)
      const existing = picked.find((item) => item._id === id)
      return {
        _id: id,
        name:
          (catalog?.name as string) ||
          (catalog?.title as string) ||
          existing?.name ||
          "",
        image: (catalog?.image as string) || catalog?.images?.[0] || existing?.image,
        slug: (catalog?.slug as string) || existing?.slug,
      }
    })
    onChange({ ...config, categorySelectedIds: ids, categoryItems: items, picked: items })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Heading</Label>
        <Input
          value={config.heading ?? ""}
          onChange={(e) => set("heading", e.target.value)}
          placeholder="e.g. Find your everyday forever"
        />
      </div>

      <div className="space-y-2">
        <Label>Small label above the heading</Label>
        <Input
          value={config.eyebrow ?? ""}
          onChange={(e) => set("eyebrow", e.target.value)}
          placeholder="e.g. Shop by category"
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
        <Label>Card style</Label>
        <Select value={style} onValueChange={(value) => set("style", value)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STYLES.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Which categories</Label>
        <Select value={source} onValueChange={(value) => set("source", value)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="catalog">From the catalog</SelectItem>
            <SelectItem value="custom">Only the ones I pick</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {source === "catalog" ? (
        <div className="space-y-2">
          <Label>Show</Label>
          <Select value={catalogLevel} onValueChange={(value) => set("catalogLevel", value)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="category">Top-level categories</SelectItem>
              <SelectItem value="subcategory">Subcategories</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">The website shows them in menu order.</p>
        </div>
      ) : (
        <ItemPicker
          endpointUrl="/api/admin/category/view"
          searchPlaceholder="Search categories..."
          selectedIds={selectedIds}
          onSelectionChange={handleSelection}
          mode="multi"
          extraItems={picked}
        />
      )}

      <div className="space-y-2">
        <Label>How many to show (blank shows all)</Label>
        <Input
          type="number"
          min={1}
          max={12}
          value={config.limit ?? ""}
          onChange={(e) => set("limit", e.target.value)}
          placeholder="e.g. 6"
        />
      </div>

      <div className="space-y-2">
        <Label>View all link (blank hides it)</Label>
        <Input
          value={(config.viewAllHref as string) ?? ""}
          onChange={(e) => set("viewAllHref", e.target.value)}
          placeholder="/category/shop-by-category"
        />
      </div>
    </div>
  )
}
