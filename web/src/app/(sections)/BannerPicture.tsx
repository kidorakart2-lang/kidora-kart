"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { bannerSpec, bannerSources, normalizeBannerPosition, type BannerArtwork } from "@banner";
import "../../../../api/src/contracts/bannerPresentation.css";

export default function BannerPicture({ banner, priority, lazy, preserveFallback }: {
  banner: BannerArtwork; priority: boolean; lazy?: boolean; preserveFallback?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = useRef<HTMLImageElement>(null);
  const rememberFailure = useCallback((img: HTMLImageElement) => {
    const key = img.currentSrc || img.src;
    if (key) setFailed((previous) => previous.includes(key) ? previous : [...previous, key]);
  }, []);
  const getSource = (device: keyof typeof bannerSpec) => bannerSources(banner, device).find((url) =>
    !failed.length || !failed.includes(new URL(url, document.baseURI).href));
  const desktop = getSource("desktop");
  const tablet = getSource("tablet");
  const mobile = getSource("mobile");
  useEffect(() => {
    // A failed eager request can finish before React attaches the error event.
    const img = image.current;
    if (img?.complete && !img.naturalWidth) rememberFailure(img);
  }, [desktop, tablet, mobile, rememberFailure]);
  if (!mobile) return null;
  const styles: CSSProperties & Record<string, string> = {};
  for (const [device, src] of Object.entries({ desktop, tablet, mobile })) {
    const variant = device as keyof typeof bannerSpec;
    styles[`--banner-position-${device}`] = normalizeBannerPosition(banner.objectPosition?.[variant] ?? "") ?? "50% 50%";
    styles[`--banner-fit-${device}`] = preserveFallback && src !== banner.images?.[variant]?.url ? "contain" : "cover";
  }
  return (
    <picture className="ratnavya-banner-art" style={styles}>
      {desktop && desktop !== tablet && <source media={`(min-width: ${bannerSpec.desktop.minWidth}px)`} srcSet={desktop} />}
      {tablet && <source media={`(min-width: ${bannerSpec.tablet.minWidth}px)`} srcSet={tablet} />}
      {/* eslint-disable-next-line @next/next/no-img-element -- R2 WebP and native art direction */}
      <img ref={image} src={mobile} alt={banner.altText ?? ""} className="ratnavya-banner-art [object-fit:var(--banner-fit-mobile)] sm:[object-fit:var(--banner-fit-tablet)] lg:[object-fit:var(--banner-fit-desktop)] object-[var(--banner-position-mobile)] sm:object-[var(--banner-position-tablet)] lg:object-[var(--banner-position-desktop)]"
        loading={lazy ? "lazy" : "eager"} fetchPriority={priority ? "high" : "low"} decoding={priority ? "auto" : "async"}
        onError={(event) => rememberFailure(event.currentTarget)} />
    </picture>
  );
}
