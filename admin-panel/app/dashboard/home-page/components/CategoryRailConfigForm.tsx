"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import ItemPicker, { type PickerItem } from "./ItemPicker"
import type { SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

type RailItem = { _id: string; name: string; image?: string; slug?: string }

/**
 * Category rail editor. Pick the categories to show; with nothing picked the
 * website shows the first categories, in menu order.
 */
export default function CategoryRailConfigForm({ config, onChange }: Props) {
  const selectedIds = (config.categorySelectedIds as string[]) || []
  const tracked = (config.categoryItems as RailItem[]) || []

  const handleSelection = (ids: string[]) => {
    onChange({
      ...config,
      categorySelectedIds: ids,
      categoryItems: tracked.filter((item) => ids.includes(item._id)),
    })
  }

  const handleItemSelect = (item: PickerItem) => {
    if (tracked.some((i) => i._id === item._id)) return
    onChange({
      ...config,
      categoryItems: [
        ...tracked,
        {
          _id: String(item._id),
          name: item.name || item.title || "",
          image: item.image || item.images?.[0],
          slug: item.slug,
        },
      ],
    })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Heading</Label>
        <Input
          value={config.heading ?? ""}
          onChange={(e) => onChange({ ...config, heading: e.target.value })}
          placeholder="e.g. Discover Our Collection"
        />
      </div>

      <ItemPicker
        endpointUrl="/api/admin/category/view"
        searchPlaceholder="Search categories..."
        selectedIds={selectedIds}
        onSelectionChange={handleSelection}
        onItemSelect={handleItemSelect}
        mode="multi"
        extraItems={tracked}
      />

      <p className="text-xs text-muted-foreground">
        The order on the website follows the menu order, not the pick order.
      </p>
    </div>
  )
}
