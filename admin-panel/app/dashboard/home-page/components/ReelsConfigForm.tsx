"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Plus, Trash2 } from "lucide-react"
import type { ReelItem, SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

/**
 * Reels editor. Each reel needs a poster image; a video file plays inline,
 * otherwise the link opens the reel page (for example an Instagram reel).
 */
export default function ReelsConfigForm({ config, onChange }: Props) {
  const items = (config.items as ReelItem[]) || []

  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })

  const updateItem = (index: number, patch: Partial<ReelItem>) => {
    const next = items.map((item, i) => (i === index ? { ...item, ...patch } : item))
    set("items", next)
  }

  const addItem = () => set("items", [...items, { video: "", poster: "", title: "", href: "" }])
  const removeItem = (index: number) => set("items", items.filter((_, i) => i !== index))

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

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Reels ({items.length})</Label>
          <Button type="button" size="sm" variant="outline" onClick={addItem}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add reel
          </Button>
        </div>

        {items.length === 0 && (
          <p className="text-xs text-muted-foreground">
            No reels yet. Add one to show the section on the website.
          </p>
        )}

        {items.map((item, index) => (
          <div key={index} className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Reel {index + 1}</p>
              <button
                type="button"
                onClick={() => removeItem(index)}
                className="text-muted-foreground hover:text-destructive cursor-pointer"
                aria-label={`Remove reel ${index + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <Input
              value={item.poster ?? ""}
              onChange={(e) => updateItem(index, { poster: e.target.value })}
              placeholder="Poster image URL (shown before play)"
            />
            <Input
              value={item.video ?? ""}
              onChange={(e) => updateItem(index, { video: e.target.value })}
              placeholder="Video URL (.mp4 or .webm) — optional"
            />
            <Input
              value={item.href ?? ""}
              onChange={(e) => updateItem(index, { href: e.target.value })}
              placeholder="Link when the reel has no video — optional"
            />
            <Input
              value={item.title ?? ""}
              onChange={(e) => updateItem(index, { title: e.target.value })}
              placeholder="Caption — optional"
            />
          </div>
        ))}
      </div>
    </div>
  )
}
