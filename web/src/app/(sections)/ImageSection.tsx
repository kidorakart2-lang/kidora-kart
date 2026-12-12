import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export interface ImageSectionProps {
  image?: string;
  alt?: string;
  eyebrow?: string;
  heading?: string;
  caption?: string;
  href?: string;
  linkLabel?: string;
}

/**
 * One large image in a 3:4 frame. The frame is full width on phones, so the
 * picture stays the biggest thing on the screen, and capped on desktop.
 */
export default function ImageSection({
  image,
  alt,
  eyebrow,
  heading,
  caption,
  href,
  linkLabel = "Discover",
}: ImageSectionProps) {
  if (!image) return null;

  return (
    <section className="w-full bg-[var(--brand-cream)] py-8 sm:py-10 lg:py-14">
      <div className="section-container">
        <div className="mx-auto w-full max-w-[720px]">
          <figure>
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-[var(--brand-surface)] shadow-[0_24px_60px_-40px_rgba(74,37,66,0.55)]">
              <Image
                src={image}
                alt={alt || heading || "Ratnavya collection"}
                fill
                sizes="(max-width: 768px) 100vw, 720px"
                className="object-cover"
              />
            </div>

            {(eyebrow || heading || caption || href) && (
              <figcaption className="mt-4 text-center sm:mt-5">
                {eyebrow && (
                  <p className="eyebrow justify-center">
                    <span className="mr-2">✦</span>
                    {eyebrow}
                  </p>
                )}
                {heading && (
                  <h2 className="display-heading mt-2 text-2xl sm:text-3xl lg:text-4xl">
                    {heading}
                  </h2>
                )}
                {caption && (
                  <p className="mx-auto mt-2 max-w-lg text-[13px] leading-relaxed text-[var(--brand-ink)]/70 sm:text-sm">
                    {caption}
                  </p>
                )}
                {href && (
                  <Link
                    href={href}
                    className="mt-3 inline-flex items-center gap-2 border-b border-[var(--brand-gold)]/50 pb-1 text-[10px] uppercase tracking-[0.2em] text-[var(--brand-plum)] transition-colors hover:border-[var(--brand-gold)] hover:text-[var(--brand-gold-dark)]"
                  >
                    {linkLabel}
                    <ArrowRight size={13} />
                  </Link>
                )}
              </figcaption>
            )}
          </figure>
        </div>
      </div>
    </section>
  );
}
