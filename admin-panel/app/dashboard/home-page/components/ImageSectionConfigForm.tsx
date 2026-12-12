"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

/** One large 3:4 image with an optional heading, caption and link. */
export default function ImageSectionConfigForm({ config, onChange }: Props) {
  const set = (key: string, value: unknown) => onChange({ ...config, [key]: value })

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Image URL</Label>
        <Input
          value={(config.image as string) ?? ""}
          onChange={(e) => set("image", e.target.value)}
          placeholder="https://... (portrait works best)"
        />
        <p className="text-xs text-muted-foreground">
          The image shows at a 3:4 shape: full width on phones, up to 720 px on desktop.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Image description (for screen readers)</Label>
        <Input
          value={(config.alt as string) ?? ""}
          onChange={(e) => set("alt", e.target.value)}
          placeholder="e.g. Silver necklace on a model"
        />
      </div>

      <div className="space-y-2">
        <Label>Small label above the heading</Label>
        <Input
          value={config.eyebrow ?? ""}
          onChange={(e) => set("eyebrow", e.target.value)}
          placeholder="e.g. The bridal edit"
        />
      </div>

      <div className="space-y-2">
        <Label>Heading</Label>
        <Input
          value={config.heading ?? ""}
          onChange={(e) => set("heading", e.target.value)}
          placeholder="e.g. Made for the big day"
        />
      </div>

      <div className="space-y-2">
        <Label>Caption</Label>
        <Textarea
          value={config.caption ?? ""}
          onChange={(e) => set("caption", e.target.value)}
          placeholder="One or two short lines under the heading"
          rows={2}
        />
      </div>

      <div className="space-y-2">
        <Label>Link</Label>
        <Input
          value={(config.href as string) ?? ""}
          onChange={(e) => set("href", e.target.value)}
          placeholder="e.g. /category/shop-by-category"
        />
      </div>

      <div className="space-y-2">
        <Label>Link text</Label>
        <Input
          value={(config.linkLabel as string) ?? ""}
          onChange={(e) => set("linkLabel", e.target.value)}
          placeholder="Discover"
        />
      </div>
    </div>
  )
}
