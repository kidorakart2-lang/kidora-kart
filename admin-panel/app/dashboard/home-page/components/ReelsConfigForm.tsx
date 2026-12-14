"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useId } from "react"
import { reelMedia } from "@reels"
import type { ReelItem, SectionConfig } from "../types"

interface Props {
  config: SectionConfig
  onChange: (cfg: SectionConfig) => void
}

const SLOTS = 3

export default function ReelsConfigForm({ config, onChange }: Props) {
  const id = useId()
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
        <Label htmlFor={id + "-heading"}>Heading</Label>
        <Input
          id={id + "-heading"}
          value={config.heading ?? ""}
          onChange={(e) => set("heading", e.target.value)}
          placeholder="e.g. See it in motion"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={id + "-eyebrow"}>Small label above the heading</Label>
        <Input
          id={id + "-eyebrow"}
          value={config.eyebrow ?? ""}
          onChange={(e) => set("eyebrow", e.target.value)}
          placeholder="e.g. Ratnavya reels"
        />
      </div>

      {items.map((item, index) => (
        <div key={index} className="space-y-2 rounded-lg border p-3">
          <p className="text-xs font-medium">Reel {index + 1}</p>
          {([
            ["href", "Public Instagram or YouTube link"],
            ["videoUrl", "Direct MP4 or WebM URL (optional)"],
            ["poster", "Cover image URL (optional)"],
            ["title", "Caption (optional)"],
          ] as const).map(([key, label]) => {
            const fieldId = `${id}-${index}-${key}`
            return <div key={key} className="space-y-1">
              <Label htmlFor={fieldId}>{label}</Label>
              <Input id={fieldId} value={item[key] ?? ""} inputMode={key === "title" ? "text" : "url"}
                onChange={(event) => updateItem(index, { [key]: event.target.value })} />
            </div>
          })}
          {item.videoUrl?.trim() && !reelMedia({ videoUrl: item.videoUrl }) && (
            <p className="text-xs text-destructive">Enter a direct HTTPS URL ending in .mp4 or .webm.</p>
          )}
        </div>
      ))}

      <p className="text-xs text-muted-foreground">
        Instagram displays its cover inside the embed and may require a tap to play.
        For muted autoplay, add a direct video URL from the Ratnavya CDN or a YouTube link.
        Without an uploaded cover, YouTube uses its thumbnail and direct videos use their first frame.
      </p>
    </div>
  )
}
