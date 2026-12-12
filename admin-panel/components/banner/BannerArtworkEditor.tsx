"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Lato, Playfair_Display } from "next/font/google";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatBytes } from "@/hooks/use-file-upload";
import SingleImageUploader from "@/components/SingleImageUploader";
import type { Banner } from "@/lib/types";
import {
  bannerDevices, bannerMaxFileBytes, bannerRatio, bannerSources, bannerSpec, heroCopy, maxImageEdge, maxImagePixels,
  type BannerDevice, type BannerImages, type BannerPositions,
} from "@banner";
import BannerCropDialog from "./BannerCropDialog";
import "../../../api/src/contracts/bannerPresentation.css";

const previewDisplay = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false });
const previewBody = Lato({ subsets: ["latin"], weight: "400", display: "swap", preload: false });

type LocalArtwork = { file: File; src: string; width: number; height: number };
export type BannerImageChanges = Partial<Record<BannerDevice, LocalArtwork | null>>;
const presets = { Center: "50% 50%", Top: "50% 0%", Bottom: "50% 100%", Left: "0% 50%", Right: "100% 50%" };
const labels = { desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" };

export function useBannerImageChanges() {
  const [changes, setChanges] = useState<BannerImageChanges>({});
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const allocated = urls.current;
    return () => { for (const url of allocated) URL.revokeObjectURL(url); allocated.clear(); };
  }, []);
  useEffect(() => {
    const active = new Set(Object.values(changes).map((item) => item?.src));
    for (const url of urls.current) {
      if (active.has(url)) continue;
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }
  }, [changes]);
  useEffect(() => {
    for (const item of Object.values(changes)) if (item) urls.current.add(item.src);
  }, [changes]);
  return [changes, setChanges] as const;
}

interface Props {
  banner: Banner | null;
  changes: BannerImageChanges;
  positions: BannerPositions;
  onImage: (device: BannerDevice, image: LocalArtwork | null | undefined) => void;
  onPosition: (device: BannerDevice, position: string) => void;
  copy: Pick<Banner, "title" | "subtitle" | "ctaLabel" | "hideTextButton">;
  disabled: boolean;
}

export default function BannerArtworkEditor({ banner, changes, positions, onImage, onPosition, copy, disabled }: Props) {
  const [preview, setPreview] = useState<BannerDevice>("desktop");
  const images: BannerImages = { ...banner?.images };
  for (const device of bannerDevices) {
    const item = changes[device];
    if (item === null) delete images[device];
    else if (item) images[device] = { url: item.src, width: item.width, height: item.height, originalSize: item.file.size };
  }
  const src = bannerSources({ images, image: images.desktop?.url ?? banner?.image }, preview)[0];
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">Tablet and mobile use fallback artwork when their own image is unavailable. Upload a dedicated mobile image for the best framing.</p>
      <div className="grid gap-3 lg:grid-cols-3">
        {bannerDevices.map((device) => <ArtworkCard key={device} device={device} item={images[device]}
          legacy={device === "desktop" ? banner?.image : undefined} changed={changes[device] !== undefined}
          saved={banner?.images?.[device]} position={positions[device] ?? presets.Center}
          onPosition={(value) => onPosition(device, value)}
          onImage={(image) => onImage(device, image)} disabled={disabled} />)}
      </div>
      <section aria-label="Responsive preview" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Storefront preview</h3>
          <div className="flex flex-wrap gap-1.5">
            {bannerDevices.map((device) => <Button key={device} size="sm" type="button" variant={device === preview ? "default" : "outline"} aria-pressed={device === preview} onClick={() => setPreview(device)}>{labels[device]}</Button>)}
          </div>
        </div>
        <div className="ratnavya-banner-frame mx-auto w-full rounded-md"
          style={{ aspectRatio: bannerRatio(preview), maxWidth: { desktop: 760, tablet: 550, mobile: 390 }[preview] }}>
          {src && <img key={src} className="ratnavya-banner-art" src={src} alt="" style={{
            objectFit: src === images[preview]?.url ? "cover" : "contain",
            objectPosition: positions[preview],
          }} onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />}
          {!copy.hideTextButton && <>
            <div className="ratnavya-banner-tint" />
            <div className="ratnavya-banner-fade" />
            <div className={`ratnavya-banner-copy ${previewBody.className}`}>
              {preview !== "mobile" && <p className="mb-2 text-xs font-medium text-[#e0c386]">{heroCopy.eyebrow}</p>}
              <p className={`banner-preview-title tracking-[-0.02em] ${previewDisplay.className}`}>{copy.title || heroCopy.title}<br /><em>{copy.subtitle || (copy.title ? "" : heroCopy.subtitle)}</em></p>
              <p className="banner-description">{heroCopy.description}</p>
              <div className="banner-actions">
                <span className="inline-flex items-center gap-2 rounded-full bg-[linear-gradient(135deg,#e0c386_0%,#cfa869_52%,#b1873f_100%)] text-[#4a2542]">{copy.ctaLabel || heroCopy.primary}<ArrowRight size={14} /></span>
                <span className="inline-flex items-center rounded-full border border-[#cfa869]/65 text-[#cfa869]">{heroCopy.secondary}</span>
              </div>
            </div>
          </>}
        </div>
      </section>
    </div>
  );
}

function ArtworkCard({ device, item, legacy, changed, saved, position, onPosition, onImage, disabled }: {
  device: BannerDevice; item?: BannerImages[BannerDevice]; legacy?: string; changed: boolean;
  saved?: BannerImages[BannerDevice]; position: string; onPosition: (position: string) => void;
  onImage: (image: LocalArtwork | null | undefined) => void; disabled: boolean;
}) {
  const id = useId();
  const [crop, setCrop] = useState(false);
  const [custom, setCustom] = useState(!Object.values<string>(presets).includes(position));
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [legacySize, setLegacySize] = useState<{ width: number; height: number }>();
  const { width, height } = bannerSpec[device];
  const src = item?.url ?? legacy;
  const actual = item?.width && item.height ? { width: item.width, height: item.height } : legacySize;
  const mismatch = actual && Math.abs(actual.width / actual.height / bannerRatio(device) - 1) > 0.015;
  const lowResolution = actual && (actual.width < width || actual.height < height);

  async function select(file: File) {
    setError("");
    setReading(true);
    try {
      const bitmap = await createImageBitmap(file);
      const dimensions = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      if (dimensions.width * dimensions.height > maxImagePixels || Math.max(dimensions.width, dimensions.height) > maxImageEdge) {
        throw new Error("Choose an image below 24 megapixels and 8,192 px per side.");
      }
      onImage({ file, src: URL.createObjectURL(file), ...dimensions });
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "Error" ? cause.message : "This image could not be decoded. Choose a new file.");
    } finally {
      setReading(false);
    }
  }

  return (
    <Card className="gap-3 p-3">
      <p className="text-xs text-muted-foreground">{width} × {height} px · {device === "desktop" ? "Primary artwork" : device === "mobile" ? "Recommended" : "Optional"}</p>
      <SingleImageUploader label={`${labels[device]} banner`} value={src ?? null} onChange={(file) => file ? void select(file) : onImage(null)}
        removable={device !== "desktop"} accept="image/jpeg,image/png,image/webp" required={device === "desktop"}
        manageObjectPreview maxSizeMB={bannerMaxFileBytes / 1024 / 1024} disabled={disabled || reading}
        previewRatio={bannerRatio(device)}
        onPreviewLoad={(image) => setLegacySize({ width: image.naturalWidth, height: image.naturalHeight })}
        onPreviewError={() => setError("This image preview could not be loaded. Replace the image to retry.")} />
      {reading && <p role="status" className="text-xs">Reading image…</p>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {actual && src && <p className="text-xs">{actual.width} × {actual.height} px</p>}
      {item?.originalSize && <p className="text-xs text-muted-foreground">Original {formatBytes(item.originalSize)}{item.size ? ` · WebP ${formatBytes(item.size)}` : " · WebP size available after save"}</p>}
      {src && mismatch && <p className="text-xs text-amber-700 dark:text-amber-300">Aspect ratio differs. The storefront may crop the edges.</p>}
      {src && lowResolution && <p className="text-xs text-amber-700 dark:text-amber-300">Below recommended resolution. The upload will preserve its size.</p>}
      <div className="flex flex-wrap gap-2">
        {src && <Button size="sm" type="button" variant="outline" disabled={disabled || reading} onClick={() => setCrop(true)}>Crop</Button>}
        {changed && <Button size="sm" type="button" variant="ghost" disabled={disabled || reading} onClick={() => { setError(""); onImage(undefined); }}>{saved || legacy ? "Undo change" : "Clear selection"}</Button>}
      </div>
      <label htmlFor={id} className="text-xs font-medium">Focal point</label>
      <select id={id} className="rounded-md border bg-background p-2 text-sm" disabled={disabled}
        value={custom ? "custom" : position}
        onChange={(event) => { setCustom(event.target.value === "custom"); if (event.target.value !== "custom") onPosition(event.target.value); }}>
        {Object.entries(presets).map(([label, value]) => <option key={value} value={value}>{label}</option>)}
        <option value="custom">Custom</option>
      </select>
      {custom && <div className="space-y-2 text-xs">
        {(["Horizontal", "Vertical"] as const).map((axis, index) => <label key={axis} className="block">
          {axis} {position.split(" ")[index]}
          <input className="block w-full" type="range" min={0} max={100} value={parseFloat(position.split(" ")[index])} disabled={disabled}
            onChange={(event) => { const values = position.split(" "); values[index] = event.target.value + "%"; onPosition(values.join(" ")); }} />
        </label>)}
      </div>}
      {crop && src && <BannerCropDialog src={src} ratio={bannerRatio(device)} onClose={() => setCrop(false)}
        onConfirm={(file) => { setCrop(false); void select(file); }} />}
    </Card>
  );
}
