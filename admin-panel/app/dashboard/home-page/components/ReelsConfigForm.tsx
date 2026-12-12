"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { ReelItem, SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

const SLOTS = 3

/**
 * Reels editor: three slots, each with a poster image, a reel link and a
 * caption. Phones show these as a slider, desktop shows three side by side.
 */
export default function ReelsConfigForm({ config, onChange }: Props) {
  const stored = (config.items as ReelItem[]) || []
  const items = Array.from({ length: SLOTS }, (_, index) => stored[index] ?? {})

  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })

  const updateItem = (index: number, patch: Partial<ReelItem>) => {
    const next = items.map((item, i) => (i === index ? { ...item, ...patch } : item))
    set("items", next)
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Heading</Label>
        <Input
          value={config.heading ?? ""}
          onChange={(e) => set("heading", e.target.value)}
          placeholder="e.g. See it in motion"
        />
      </div>

      <div className="space-y-2">
        <Label>Small label above the heading</Label>
        <Input
          value={config.eyebrow ?? ""}
          onChange={(e) => set("eyebrow", e.target.value)}
          placeholder="e.g. Ratnavya reels"
        />
      </div>

      {items.map((item, index) => (
        <div key={index} className="space-y-2 rounded-lg border p-3">
          <p className="text-xs font-medium">Reel {index + 1}</p>
          <Input
            value={item.poster ?? ""}
            onChange={(e) => updateItem(index, { poster: e.target.value })}
            placeholder="Poster image URL"
          />
          <Input
            value={item.href ?? ""}
            onChange={(e) => updateItem(index, { href: e.target.value })}
            placeholder="Reel link (Instagram or YouTube)"
          />
          <Input
            value={item.title ?? ""}
            onChange={(e) => updateItem(index, { title: e.target.value })}
            placeholder="Caption — optional"
          />
        </div>
      ))}

      <p className="text-xs text-muted-foreground">
        Leave a slot empty to hide it. Slots with a poster or a link show on the website; the link
        opens in a new tab.
      </p>
    </div>
  )
}
