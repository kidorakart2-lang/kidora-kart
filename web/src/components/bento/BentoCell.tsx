"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BentoCell {
  image?: string;
  title?: string;
  subtitle?: string;
  linkType?: string;
  linkTarget?: string;
  linkExternalUrl?: string;
}

interface CellLinkProps {
  cell: BentoCell;
  className?: string;
  children: React.ReactNode;
}

export function CellLink({ cell, className, children }: CellLinkProps) {
  const hasLink =
    cell.linkType &&
    cell.linkType !== "none" &&
    (cell.linkTarget || cell.linkExternalUrl);

  const href =
    cell.linkType === "external"
      ? cell.linkExternalUrl
      : cell.linkType === "product"
        ? `/product-details/${cell.linkTarget}`
        : cell.linkTarget
          ? `/category/${cell.linkTarget}`
          : undefined;

  if (hasLink && href) {
    if (cell.linkType === "external") {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
          {children}
        </a>
      );
    }
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }

  return <div className={className}>{children}</div>;
}

interface BentoCellContentProps {
  cell: BentoCell;
  className?: string;
}

export function BentoCellContent({ cell, className }: BentoCellContentProps) {
  return (
    <div
      className={cn(
        "group relative flex h-full flex-col justify-end overflow-hidden rounded-[1.25rem] border border-[var(--brand-gold)]/25 bg-[var(--brand-section-bg,#fbf7f2)] transition-shadow duration-300 hover:shadow-[0_18px_40px_-24px_rgba(75,49,71,0.55)]",
        className,
      )}
    >
      {cell.image ? (
        <div className="absolute inset-0 overflow-hidden">
          <Image
            src={cell.image}
            alt={cell.title || ""}
            fill
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            sizes="(max-width: 768px) 100vw, 50vw"
            draggable={false}
          />
        </div>
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_30%_20%,#7d5a74,#4b3147)]" />
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#2a1a27]/85 via-[#2a1a27]/25 to-transparent"
      />

      <div className="relative z-10 p-5 sm:p-6">
        <p className="text-[9.5px] uppercase tracking-[0.26em] text-[var(--brand-gold)]">
          Collection
        </p>
        {cell.title && (
          <h3 className="display-heading mt-1.5 text-xl leading-snug text-[var(--brand-cream)] sm:text-2xl">
            {cell.title}
          </h3>
        )}
        {(cell.subtitle || cell.linkType) && (
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--brand-cream)]/75">
            {cell.subtitle || "Explore the edit"}
          </p>
        )}
        <span className="mt-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-[var(--brand-cream)]">
          Shop
          <span className="grid size-6 place-items-center rounded-full border border-[var(--brand-gold)]/55 text-[var(--brand-gold)] transition-transform duration-300 group-hover:translate-x-0.5">
            <ArrowRight size={11} />
          </span>
        </span>
      </div>
    </div>
  );
}
