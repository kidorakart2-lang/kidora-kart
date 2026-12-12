"use client";

import { Loader2 } from "lucide-react";
import type { ColorItem } from "@/types";

interface ProductPurchaseBarProps {
  price: number;
  mrp?: number | null;
  colors: ColorItem[];
  selectedColor: string | null;
  onSelectColor: (id: string) => void;
  onAddToCart: () => void;
  onBuyNow: () => void;
  loading: boolean;
  outOfStock: boolean;
}

/**
 * Mobile purchase bar for the product page. It replaces the global tab bar so
 * the price, colour choice and both buy actions stay one tap away.
 */
export default function ProductPurchaseBar({
  price,
  mrp,
  colors,
  selectedColor,
  onSelectColor,
  onAddToCart,
  onBuyNow,
  loading,
  outOfStock,
}: ProductPurchaseBarProps) {
  return (
    <div
      id="product-purchase-bar"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[var(--brand-gold)]/30 bg-white/97 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_30px_-24px_rgba(74,37,66,0.6)] backdrop-blur-sm md:hidden"
    >
      {colors.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto px-4 pt-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="shrink-0 text-[9px] uppercase tracking-[0.18em] text-[var(--brand-ink)]/55">Colour</span>
          {colors.map((color) => {
            const isSelected = selectedColor === color._id;
            return (
              <button
                key={color._id}
                type="button"
                onClick={() => onSelectColor(color._id)}
                aria-label={`Colour ${color.name || color.code}`}
                aria-pressed={isSelected}
                className={`size-6 shrink-0 rounded-full border transition-shadow ${
                  isSelected
                    ? "border-[var(--brand-plum)] shadow-[0_0_0_2px_var(--brand-plum)]"
                    : "border-[var(--brand-gold)]/40"
                }`}
                style={{ backgroundColor: color.code || "#ccc" }}
              />
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="min-w-0">
          <p className="font-numeric text-lg font-bold leading-none text-[var(--brand-plum)]">
            ₹{price.toLocaleString("en-IN")}
          </p>
          {mrp && mrp > price && (
            <p className="font-numeric mt-1 text-[11px] leading-none text-[var(--brand-ink)]/50 line-through">
              ₹{mrp.toLocaleString("en-IN")}
            </p>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onAddToCart}
            disabled={outOfStock || loading}
            className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--brand-plum)] px-4 text-[10.5px] uppercase tracking-[0.14em] text-[var(--brand-plum)] disabled:opacity-45"
          >
            {loading && <Loader2 size={13} className="animate-spin" />}
            Add to cart
          </button>
          <button
            type="button"
            onClick={onBuyNow}
            disabled={outOfStock}
            className="h-11 rounded-full bg-[var(--brand-plum)] px-5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--brand-cream)] disabled:opacity-45"
          >
            {outOfStock ? "Sold out" : "Buy now"}
          </button>
        </div>
      </div>
    </div>
  );
}
