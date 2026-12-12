"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { bannerMaxFileBytes } from "@banner";

export default function BannerCropDialog({ src, ratio, onClose, onConfirm }: {
  src: string;
  ratio: number;
  onClose: () => void;
  onConfirm: (file: File) => void;
}) {
  const id = useId();
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [resolution, setResolution] = useState({ width: 0, height: 0 });
  const [position, setPosition] = useState({ left: 50, top: 50 });
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { width, height } = resolution;
  const cropWidth = Math.min(width, height * ratio) / zoom;
  const cropHeight = cropWidth / ratio;
  const x = (width - cropWidth) * (position.left / 100);
  const y = (height - cropHeight) * (position.top / 100);

  async function confirmCrop() {
    if (!image.current || !width || cropWidth < 1 || cropHeight < 1) return;
    setSaving(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(cropWidth);
      canvas.height = Math.floor(cropHeight);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not open the crop editor.");
      context.drawImage(image.current, x, y, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob || blob.size > bannerMaxFileBytes) {
        throw new Error("This lossless crop exceeds 12 MB. Use a smaller source or crop further.");
      }
      onConfirm(new File([blob], "banner-crop.png", { type: "image/png" }));
    } catch (cause) {
      setError(cause instanceof DOMException
        ? "The saved image origin does not allow cropping. Download it and select it as a local file."
        : cause instanceof Error ? cause.message : "The crop could not be exported.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>Crop banner artwork</DialogTitle>
        <DialogDescription>Drag to frame the image or use the position sliders. The frame keeps the selected device ratio.</DialogDescription>
        <div className="relative touch-none overflow-hidden rounded-md bg-muted" style={{ aspectRatio: ratio }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, ...position };
          }}
          onPointerMove={(event) => {
            if (!drag.current || !width) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const clamp = (value: number) => Math.min(100, Math.max(0, value));
            setPosition({
              left: clamp(drag.current.left - 100 * (event.clientX - drag.current.x) * cropWidth / rect.width / Math.max(1, width - cropWidth)),
              top: clamp(drag.current.top - 100 * (event.clientY - drag.current.y) * cropHeight / rect.height / Math.max(1, height - cropHeight)),
            });
          }}
          onLostPointerCapture={() => { drag.current = null; }}>
          <img ref={image} src={src} crossOrigin="anonymous" draggable={false} alt="Crop preview"
            className="pointer-events-none absolute max-w-none"
            style={width ? {
              width: `${100 * width / cropWidth}%`, height: `${100 * height / cropHeight}%`,
              left: `${-100 * x / cropWidth}%`, top: `${-100 * y / cropHeight}%`,
            } : { visibility: "hidden" }}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              setResolution({ width: naturalWidth, height: naturalHeight });
            }}
            onError={() => setError("The crop editor could not read this image. Select a local copy and retry.")} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label htmlFor={id + "-zoom"}>Zoom<input id={id + "-zoom"} type="range" className="block w-full" min={1} max={4} step={0.01} value={zoom} onChange={(event) => setZoom(+event.target.value)} /></label>
          <label htmlFor={id + "-x"}>Horizontal position<input id={id + "-x"} type="range" className="block w-full" value={position.left} onChange={(event) => setPosition({ ...position, left: +event.target.value })} /></label>
          <label htmlFor={id + "-y"}>Vertical position<input id={id + "-y"} type="range" className="block w-full" value={position.top} onChange={(event) => setPosition({ ...position, top: +event.target.value })} /></label>
        </div>
        {width > 0 && <p className="text-sm text-muted-foreground">Crop output {Math.floor(cropWidth)} × {Math.floor(cropHeight)} px</p>}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => { setZoom(1); setPosition({ left: 50, top: 50 }); }}>Reset</Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={saving || !width || cropWidth < 1 || cropHeight < 1} onClick={() => void confirmCrop()}>{saving ? "Exporting…" : "Confirm crop"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
