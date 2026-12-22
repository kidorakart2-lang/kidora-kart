"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Gift, Plus, Sparkles } from "lucide-react";

export interface OfferDealProduct {
  id: string;
  name: string;
  slug: string;
  image?: string;
  price: number;
  discountPrice: number;
  stock: number;
  colorId: string | null;
}

export interface OfferDeal {
  id: string;
  code: string;
  kind: string;
  title: string;
  buyQuantity: number | null;
  freeQuantity: number | null;
  bundlePricePaise: number | null;
  eligibleProductIds: string[];
  productIds: string[];
  categoryIds: string[];
  variantIds: string[];
  products: OfferDealProduct[];
}

interface OfferDealCarouselProps {
  offers: OfferDeal[];
  mode: "cart" | "product";
  currentCount?: (offer: OfferDeal) => number;
  productQuantity?: number;
  onAdd?: (product: OfferDealProduct) => void;
  onBuy?: (offer: OfferDeal, quantity: number) => void;
  busyProductId?: string | null;
}

const money = (amount: number) => `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function offerTarget(offer: OfferDeal) {
  const paid = offer.buyQuantity ?? 1;
  return offer.kind === "buy_x_get_y" ? paid + (offer.freeQuantity ?? 0) : paid;
}

function offerHeading(offer: OfferDeal) {
  if (offer.kind === "buy_x_get_y") return `BUY ${offer.buyQuantity}, GET ${offer.freeQuantity} FREE`;
  if (offer.kind === "bundle") return `ANY ${offer.buyQuantity} FOR ${money((offer.bundlePricePaise ?? 0) / 100)}`;
  return offer.title;
}

export default function OfferDealCarousel({
  offers,
  mode,
  currentCount = () => 0,
  productQuantity = 1,
  onAdd,
  onBuy,
  busyProductId,
}: OfferDealCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (offers.length === 0) return null;
  const index = activeIndex % offers.length;
  const offer = offers[index]!;
  const target = Math.max(1, offerTarget(offer));
  const count = mode === "cart" ? currentCount(offer) : productQuantity;
  const remainder = count % target;
  const progressCount = count >= target && remainder === 0 ? target : remainder;
  const leftToGo = count >= target && remainder === 0 ? 0 : target - progressCount;
  const segments = Array.from({ length: target }, (_, segment) => segment < progressCount);

  return (
    <section className={mode === "cart"
      ? "overflow-hidden rounded-2xl border border-[#ded7cd] bg-[#f7f1e9] p-4 sm:p-5"
      : "overflow-hidden rounded-xl border border-[#d9d1c5] bg-[#f7f1e9] p-3.5 sm:p-4"}
      aria-label="Available bundle offers">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[13px] font-bold tracking-[0.04em] text-[#282722] sm:text-sm">
            <Gift size={16} className="shrink-0 text-[#85713e]" aria-hidden="true" />
            <span className="truncate">{offerHeading(offer)}</span>
          </p>
          {offer.title && offer.title.toUpperCase() !== offerHeading(offer).toUpperCase() && (
            <p className="mt-1 text-xs text-[#625f58]">{offer.title}</p>
          )}
        </div>
        {offers.length > 1 && (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-full border border-[#d9d1c5] bg-white px-2.5 py-1 text-xs font-semibold text-[#302e29]" aria-live="polite">
              {index + 1}/{offers.length}
            </span>
            <button type="button" onClick={() => setActiveIndex((index - 1 + offers.length) % offers.length)}
              aria-label="Previous offer" className="grid size-8 place-items-center rounded-full border border-[#d9d1c5] bg-white text-[#332f28] hover:bg-[#eee6dc]">
              <ArrowLeft size={15} />
            </button>
            <button type="button" onClick={() => setActiveIndex((index + 1) % offers.length)}
              aria-label="Next offer" className="grid size-8 place-items-center rounded-full border border-[#d9d1c5] bg-white text-[#332f28] hover:bg-[#eee6dc]">
              <ArrowRight size={15} />
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex gap-1.5" aria-label={`${progressCount} of ${target} qualifying pieces toward the next offer`}>
        {segments.map((filled, segment) => (
          <span key={segment} className={`h-1.5 flex-1 rounded-full ${filled ? "bg-[#312e27]" : "bg-[#ddd8d0]"}`} />
        ))}
        <span className="sr-only">{progressCount} of {target} qualifying pieces toward the next offer</span>
      </div>
      <p className="mt-2 text-[13px] text-[#625f58]">
        {leftToGo === 0 ? "Offer unlocked for this order." : `Add ${leftToGo} more ${leftToGo === 1 ? "piece" : "pieces"} to unlock this offer.`}
      </p>

      {mode === "cart" ? (
        offer.products.length > 0 ? (
          <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">
            {offer.products.map((product) => {
              const saving = Math.max(0, product.price - product.discountPrice);
              return (
                <article key={product.id} className="w-[min(78vw,280px)] shrink-0 snap-start rounded-xl border border-[#e2ddd6] bg-white p-3 sm:w-[300px]">
                  <div className="flex gap-3">
                    <div className="relative size-[76px] shrink-0 overflow-hidden rounded-lg bg-[#eee8df] sm:size-[88px]">
                      <Image src={product.image || "/placeholder.svg"} alt={product.name} fill sizes="88px" className="object-cover" />
                      {saving > 0 && <span className="absolute left-0 top-0 rounded-br-md bg-[#287442] px-1.5 py-1 text-[10px] font-bold leading-none text-white">{Math.round((saving / product.price) * 100)}%<br />OFF</span>}
                    </div>
                    <div className="min-w-0 flex-1 self-center">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8a774c]">Eligible piece</p>
                      <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-[#302e29]">{product.name}</p>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
                        {saving > 0 && <span className="text-xs text-[#817d76] line-through">{money(product.price)}</span>}
                        <span className="text-sm font-semibold text-[#302e29]">{money(product.discountPrice)}</span>
                      </div>
                    </div>
                  </div>
                  <button type="button" disabled={!product.colorId || product.stock < 1 || busyProductId === product.id}
                    onClick={() => onAdd?.(product)}
                    className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#45433e] px-3 text-sm font-bold text-[#302e29] transition-colors hover:bg-[#f4f1ed] disabled:cursor-not-allowed disabled:opacity-50">
                    <Plus size={16} />{busyProductId === product.id ? "Adding…" : "ADD"}
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 rounded-lg bg-white/80 px-3 py-2 text-xs text-[#625f58]">No eligible items are in stock right now.</p>
        )
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-[#625f58]"><Sparkles size={14} className="text-[#8a774c]" /> Checkout applies this offer automatically.</p>
          <button type="button" onClick={() => onBuy?.(offer, target)}
            className="min-h-11 rounded-full bg-[#3d392d] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#29271f]">
            Buy {target} {target === 1 ? "piece" : "pieces"}
          </button>
        </div>
      )}
      <div className="sr-only" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={progressCount} />
    </section>
  );
}
