"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Film } from "lucide-react";
import { reelMedia, safeReelUrl, type ReelItem, type ReelMedia } from "@reels";

export type { ReelItem } from "@reels";

export default function ReelsSection({
  heading, eyebrow = "Ratnavya reels", items = [],
}: { heading?: string; eyebrow?: string; items?: ReelItem[] }) {
  const reels = items.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const media = reelMedia(item);
    const poster = safeReelUrl(item.poster) || (media?.kind === "youtube" ? media.poster : undefined);
    const href = media && "href" in media ? media.href : safeReelUrl(item.href);
    return media || poster || href ? [{ title: item.title, media, poster, href }] : [];
  }).slice(0, 3);
  if (!reels.length) return null;

  return (
    <section className="border-y border-[var(--brand-gold)]/20 bg-[var(--brand-section-bg)] py-10 sm:py-14" aria-label={heading || "See it in motion"}>
      <div className="section-container">
        <header className="mb-6 text-center sm:mb-8">
          {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
          <h2 className="display-heading text-3xl sm:text-4xl">{heading || "See it in motion"}</h2>
        </header>
        <div aria-label="Reel carousel" role="group" tabIndex={reels.length > 1 ? 0 : undefined}
          className={`mx-auto flex max-w-[66rem] snap-x snap-mandatory gap-3 overflow-x-auto pb-3 focus-visible:outline-2 focus-visible:outline-offset-2 sm:gap-4 lg:justify-center ${reels.length === 1 ? "justify-center" : ""}`}>
          {reels.map((reel, index) => <ReelCard key={`${reel.media?.src || reel.href || reel.poster}-${index}`} {...reel} index={index} />)}
        </div>
      </div>
    </section>
  );
}

interface CardProps {
  title?: string;
  href?: string;
  poster?: string;
  media?: ReelMedia;
  index: number;
}

function ReelCard({ title, href, poster, media, index }: CardProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const src = media?.src;

  useEffect(() => {
    if (!frame.current || !src) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setReducedMotion(preference.matches);
    syncPreference();
    preference.addEventListener("change", syncPreference);
    if (!("IntersectionObserver" in window)) {
      const frameId = requestAnimationFrame(() => setVisible(true));
      return () => {
        cancelAnimationFrame(frameId);
        preference.removeEventListener("change", syncPreference);
      };
    }
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.15);
    }, { threshold: 0.15 });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", syncPreference);
    };
  }, [src]);

  const label = title || `Reel ${index + 1}`;
  const linkLabel = media?.kind === "instagram" ? "View on Instagram" : media?.kind === "youtube" ? "View on YouTube" : "Open source";
  return (
    <article className="w-[min(100%,320px)] shrink-0 snap-center overflow-hidden rounded-2xl border border-[var(--brand-gold)]/25 bg-[var(--brand-surface)] lg:w-[calc((100%-2rem)/3)]">
      <div ref={frame} className="relative aspect-[9/16] overflow-hidden bg-[#2a1a27]">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element -- the provider or CDN already serves this cover
          <img src={poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover"
            onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_top,#6c4c65,#2a1a27)]" aria-hidden="true">
            <Film className="size-8 text-white/55" strokeWidth={1.25} />
          </div>
        )}
        {visible && media && <ReelPlayer key={media.src} media={media} poster={poster} label={label} autoplay={!reducedMotion} />}
      </div>
      {(title || href) && <footer className="flex min-h-12 flex-wrap items-center justify-between gap-x-2 px-3 py-1">
        {title && <p className="min-w-0 flex-1 py-1.5 text-sm font-medium text-[var(--brand-ink)]">{title}</p>}
        {href && <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${linkLabel} — ${label}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-[var(--brand-gold-dark)] hover:underline">
          {linkLabel}<ArrowUpRight size={13} aria-hidden="true" />
        </a>}
      </footer>}
    </article>
  );
}

function ReelPlayer({ media, label, poster, autoplay }: {
  media: ReelMedia; label: string; poster?: string; autoplay: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element || !autoplay) return;
    element.muted = true;
    void element.play().catch(() => {
      // The native controls remain available when the browser requires a tap.
    });
  }, [autoplay]);

  if (failed) return <p className="absolute inset-x-0 bottom-0 bg-black/75 p-3 text-sm text-white" role="status">This reel could not load.</p>;

  if (media.kind === "video") {
    return (
      <video ref={video} src={media.src} poster={poster} title={label} controls playsInline muted loop preload="auto"
        onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
    );
  }

  const src = media.kind === "youtube" ? `${media.src}?autoplay=${autoplay ? 1 : 0}&mute=1&playsinline=1&rel=0` : media.src;
  const showFrame = ready || !poster;
  return (
    <iframe src={src} title={label} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
      onLoad={() => setReady(true)} onError={() => setFailed(true)} tabIndex={showFrame ? undefined : -1}
      className={`absolute inset-0 size-full border-0 ${showFrame ? "" : "pointer-events-none opacity-0"}`} />
  );
}
