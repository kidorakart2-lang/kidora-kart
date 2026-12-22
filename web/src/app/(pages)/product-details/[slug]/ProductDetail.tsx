"use client";
import { useState, useEffect, useMemo } from "react";
import { Star, Package, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";

import ProductReviews from "@/components/product/product-reviews";
import ImageSlider from "@/components/product/image-slider";
import { getAuthToken } from "@/lib/cookies";
import { useCheckoutConfig } from "@/lib/useCheckoutConfig";
import { useDispatch } from "react-redux";
import { addToCart, setBuyNowItem } from "@/redux/features/cart";
import { toast } from "sonner";
import { useSelector } from "react-redux";
import { useIsMobile } from "@/hooks/use-mobile";
import RelatedProducts from "@/components/product/RelatedProducts";
import Personalized from "@/components/product/Personalized";
import DeliveryCheck from "@/components/product/DeliveryCheck";
import ProductPurchaseBar from "@/components/product/ProductPurchaseBar";
import { addToWishlist, removeFromWishlist } from "@/redux/features/wishlist";
import type { RootState } from "@/redux/store/store";
import type { ColorItem } from "@/types";

import ProductFaqSection from "@/components/product/ProductFaqSection";
import ColorPicker from "@/components/product/ColorPicker";
import QuantitySelector from "@/components/product/QuantitySelector";
import VariantSelector from "@/components/product/VariantSelector";
import ActionButtons from "@/components/product/ActionButtons";
import ProductNotFound from "@/components/product/ProductNotFound";
import OfferDealCarousel, { type OfferDeal } from "@/components/promotion/OfferDealCarousel";

import type { ProductData, ProductVariant } from "@/types";

interface ProductDetailsPageProps {
  details: ProductData;
}

export default function ProductDetailsPage({ details }: ProductDetailsPageProps) {
  const [quantity, setQuantity] = useState(1);
  const [product, setProduct] = useState(details);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [selectedColor, setSelectedColor] = useState<string | null>(
    details?.colors?.[0]?._id || null
  );
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [showVideo, setShowVideo] = useState(false);
  const [offers, setOffers] = useState<OfferDeal[]>([]);
  const isMobile = useIsMobile();
  const { data: checkoutConfig } = useCheckoutConfig();
  const freeDeliveryThreshold = checkoutConfig?.display.freeDeliveryThreshold;
  const shippingSummary = freeDeliveryThreshold
    ? `Free shipping over ₹${freeDeliveryThreshold.toLocaleString("en-IN")}`
    : "Free shipping available";

  useEffect(() => {
    if (details && Object.keys(details).length > 0) {
      setProduct(details);
    }
  }, [details]);

  // Automatic offers that match this product (first order, category bundles).
  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    fetch("/api/website/offers", {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: "include",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (!active || !json?._status) return;
        setOffers((json._data?.offers ?? []) as OfferDeal[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!product || Object.keys(product).length === 0 || !product.name) {
    return <ProductNotFound />;
  }

  const isWishlisted = useSelector((state: RootState) =>
    state?.wishlist?.wishlistItems?.find((item) => item._id === product?._id)
  );

  const handleWishlist = async () => {
    const isLoggedIn = !!getAuthToken();
    setWishlistLoading(true);

    if (isWishlisted) {
      if (isLoggedIn) {
        try {
          const response = await fetch("/api/website/wishlist/remove/" + product?._id, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${getAuthToken()}`,
            },
            body: JSON.stringify({ productId: product?._id }),
          });
          const responseData = await response.json();
          if (response.ok || responseData._status) {
            dispatch(removeFromWishlist({ _id: product?._id }));
            toast.success(responseData._message);
          } else {
            toast.error(responseData._message);
          }
        } catch (error) {
          const serverErr = error as { response?: { data?: { message?: string } }; message?: string };
          toast.error(serverErr?.response?.data?.message || (error instanceof Error ? error.message : "Something went wrong"));
        } finally {
          setWishlistLoading(false);
        }
      } else {
        dispatch(removeFromWishlist({ _id: product?._id, isGuest: true }));
        toast.success("Removed from wishlist");
        setWishlistLoading(false);
      }
    } else {
      if (isLoggedIn) {
        try {
          const response = await fetch("/api/website/wishlist/add", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${getAuthToken()}`,
            },
            body: JSON.stringify({ productId: product?._id }),
          });
          const responseData = await response.json();
          if (response.ok || responseData._status) {
            dispatch(addToWishlist({ _id: product?._id, slug: product?.slug }));
            toast.success(responseData._message);
          } else {
            toast.error(responseData._message);
          }
        } catch (error) {
          const serverErr = error as { response?: { data?: { message?: string } }; message?: string };
          toast.error(serverErr?.response?.data?.message || (error instanceof Error ? error.message : "Something went wrong"));
        } finally {
          setWishlistLoading(false);
        }
      } else {
        dispatch(addToWishlist({ _id: product?._id, slug: product?.slug, isGuest: true }));
        toast.success("Added to wishlist");
        setWishlistLoading(false);
      }
    }
  };

  const handleIncrement = () =>
    setQuantity((prev) => Math.min(prev + 1, product.stock || 10));
  const handleDecrement = () => setQuantity((prev) => Math.max(1, prev - 1));

  const handleBuyNow = async () => {
    // A selected variant overrides quantity + price (server recomputes from DB,
    // so this is purely a display/UX hint). Base product when no variant chosen.
    const effectiveQuantity = selectedVariant ? selectedVariant.quantity : quantity;
    const buyNowItem: Record<string, unknown> = {
      productId: product._id,
      slug: product.slug,
      quantity: effectiveQuantity,
    };
    if (selectedColor) {
      buyNowItem.colorId = selectedColor;
    }
    if (selectedVariant?._id) {
      buyNowItem.variantId = selectedVariant._id;
      buyNowItem.variantName = selectedVariant.name;
    }
    dispatch(setBuyNowItem(buyNowItem));
    router.push("/checkout?type=direct");
  };

  const handleSelectVariant = (variant: ProductVariant) => {
    setSelectedVariantId((prev) => (prev === variant._id ? null : (variant._id ?? null)));
  };

  const renderStars = (rating: number) =>
    Array.from({ length: 5 }).map((_, i) => (
      <Star
        key={i}
        size={14}
        className={
          i < Math.floor(rating || 0)
            ? "fill-[var(--brand-gold)] text-[var(--brand-gold)]"
            : "fill-[var(--brand-surface)] text-[var(--brand-surface)]"
        }
        strokeWidth={1.5}
      />
    ));

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied to clipboard");
      }
    } catch {
      /* user dismissed the share sheet */
    }
  };

  const allImages: string[] = useMemo(() => {
    const selected = product.colorGalleries?.find((gallery) =>
      String(gallery.colorId) === selectedColor);
    const base = selected?.images?.length
      ? selected.images
      : [product.image, ...(product.images ?? [])].filter((image): image is string => !!image);
    const variantImage = product.variants?.find((v) => v._id === selectedVariantId)?.image;
    return variantImage ? [variantImage, ...base.filter((image) => image !== variantImage)] : base;
  }, [product, selectedColor, selectedVariantId]);

  const matchingOffers = useMemo(() => {
    const productCategoryIds = (product.category ?? []).map((cat) =>
      String((cat as unknown as { _id?: string })._id ?? cat));
    return offers.filter((offer) =>
      (offer.kind === "buy_x_get_y" || offer.kind === "bundle") &&
      (offer.eligibleProductIds?.includes(product._id) ||
        offer.productIds?.includes(product._id) ||
        product.variants?.some((variant) => offer.variantIds?.includes(String(variant._id))) ||
        offer.categoryIds?.some((id) => productCategoryIds.includes(String(id)))) &&
      (offer.kind !== "buy_x_get_y" || (offer.buyQuantity ?? 0) + (offer.freeQuantity ?? 0) <= (checkoutConfig?.maxUnitsPerProduct ?? 10)) &&
      (offer.kind !== "bundle" || (offer.buyQuantity ?? 0) <= (checkoutConfig?.maxUnitsPerProduct ?? 10)) &&
      ((offer.kind === "buy_x_get_y" ? (offer.buyQuantity ?? 0) + (offer.freeQuantity ?? 0) : (offer.buyQuantity ?? 0)) <= (product.stock ?? checkoutConfig?.maxUnitsPerProduct ?? 10))
    );
  }, [offers, product, checkoutConfig?.maxUnitsPerProduct]);

  const buyBundleOffer = (offer: OfferDeal, targetQuantity: number) => {
    if (!selectedColor) {
      toast.error("Choose a colour before buying this offer");
      return;
    }
    dispatch(setBuyNowItem({
      productId: product._id,
      slug: product.slug,
      colorId: selectedColor,
      quantity: targetQuantity,
    }));
    router.push(`/checkout?type=direct&offer=${encodeURIComponent(offer.code)}`);
  };

  const cartObj: Record<string, unknown> = {
    productId: product._id,
    slug: product.slug,
    quantity: quantity,
  };
  // Only include colorId if a color is actually selected
  if (selectedColor) {
    cartObj.colorId = selectedColor;
  }

  const handleAddToCart = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const isLoggedIn = !!getAuthToken();
    setLoading(true);

    if (isLoggedIn) {
      try {
        const response = await fetch("/api/website/cart/add", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getAuthToken()}`,
          },
          body: JSON.stringify(cartObj),
        });
        const responseData = await response.json();
        if (response.ok || responseData._status) {
          dispatch(addToCart(cartObj));
          toast.success(responseData._message);
        } else {
          toast.error(responseData._message);
        }
      } catch (error) {
        const serverErr = error as { response?: { data?: { message?: string } }; message?: string };
        toast.error(serverErr?.response?.data?.message || (error instanceof Error ? error.message : "Something went wrong"));
      } finally {
        setLoading(false);
      }
    } else {
      dispatch(addToCart({ ...cartObj, isGuest: true }));
      toast.success("Added to cart");
      setLoading(false);
    }
  };

  const discountPercentage =
    product.price && product.discount_price
      ? Math.round(((product.price - product.discount_price) / product.price) * 100)
      : 0;

  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;

  // Derive the selected variant by _id every render so a server-side refresh
  // (details change) never leaves a stale variant object on screen.
  const selectedVariant =
    product.variants?.find((v) => v._id === selectedVariantId) ?? null;

  // Per-unit price of the selected pack (for the "₹X per unit" hint).
  const selectedVariantUnit =
    selectedVariant && selectedVariant.quantity > 0
      ? Math.round((selectedVariant.price / selectedVariant.quantity) * 100) / 100
      : null;

  const displayPrice = selectedVariant ? selectedVariant.price : product.discount_price || product.price || 0;
  const displayMrp = selectedVariant
    ? selectedVariant.mrp ?? product.price * selectedVariant.quantity
    : product.discount_price
      ? product.price
      : null;

  return (
    <div className="bg-[var(--brand-cream)]/40 pb-32 md:pb-0">
      {/* ── Product hero section ── */}
      <section className="mx-auto max-w-7xl px-4 pt-4 pb-8 sm:px-6 lg:px-8 lg:pt-8">
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-12">
          {/* ── Left: Images ── */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            className="order-1 min-w-0 lg:order-none"
          >
            <ImageSlider
              key={`${selectedColor ?? "default"}:${selectedVariantId ?? ""}`}
              images={allImages}
              productName={product.name}
              isNewArrival={product.isNewArrival ?? false}
              isMobile={isMobile}
              videoUrl={product.videoUrl}
              showVideo={showVideo}
              onShowVideo={() => setShowVideo((prev) => !prev)}
            />
          </motion.div>

          {/* ── Right: Purchase panel (sticky on desktop) ── */}
          <div className="order-2 min-w-0 pb-1 lg:hidden">
            {product.category?.[0]?.name && <p className="eyebrow">{product.category[0].name}</p>}
            <h1 className="display-heading mt-2 text-[2rem] leading-[1.08] tracking-tight sm:text-4xl">{product.name}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-[var(--brand-ink)]/70">
              <span className="inline-flex items-center gap-1.5"><span className="flex items-center gap-0.5">{renderStars(product.rating ?? 0)}</span><span>{product.rating ? Number(product.rating).toFixed(1) : "0.0"} · {product.reviewCount || 0} reviews</span></span>
              <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--brand-ink)]/60">SKU {(product.sku || product._id.slice(-6)).replace(/^TOY-/i, "RAT-")}</span>
              <button type="button" onClick={handleShare} className="inline-flex min-h-11 items-center gap-1.5 transition-colors hover:text-[var(--brand-plum)]"><Share2 size={13} /> Share</button>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="order-3 flex min-w-0 flex-col lg:order-none lg:sticky lg:top-28 lg:self-start"
          >
            <div className="rounded-[4px] border border-[var(--brand-gold)]/25 bg-white p-5 shadow-[0_30px_70px_-52px_rgba(74,37,66,0.55)] sm:p-6 lg:p-7">
              <div className="mb-6 hidden lg:block">
                {product.category?.[0]?.name && <p className="eyebrow">{product.category[0].name}</p>}
                <h1 className="display-heading mt-2 text-[2.65rem] leading-[1.03] tracking-tight">{product.name}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-[var(--brand-ink)]/70">
                  <span className="inline-flex items-center gap-1.5"><span className="flex items-center gap-0.5">{renderStars(product.rating ?? 0)}</span><span>{product.rating ? Number(product.rating).toFixed(1) : "0.0"} · {product.reviewCount || 0} reviews</span></span>
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[var(--brand-ink)]/60">SKU {(product.sku || product._id.slice(-6)).replace(/^TOY-/i, "RAT-")}</span>
                  <button type="button" onClick={handleShare} className="inline-flex min-h-11 items-center gap-1.5 transition-colors hover:text-[var(--brand-plum)]"><Share2 size={13} /> Share</button>
                </div>
              </div>
              <div className="mb-5 flex items-center justify-between gap-4">
                <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--brand-gold-dark)]">
                  The piece
                </p>
                <span className={`inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] ${(product.stock ?? 0) > 0 ? "text-[#4c6b4f]" : "text-[var(--brand-mauve)]"}`}>
                  <span className={`size-1.5 rounded-full ${(product.stock ?? 0) > 0 ? "bg-[#6f8f6f]" : "bg-[var(--brand-mauve)]"}`} />
                  {(product.stock ?? 0) > 0 ? "Ready to ship" : "Sold out"}
                </span>
              </div>

            {/* Price */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="mb-6"
            >
              <div className="flex items-baseline gap-4">
                {selectedVariant ? (
                  <>
                    <span
                      className="font-numeric font-semibold text-3xl tracking-tight text-[var(--brand-plum)] sm:text-4xl"
                    >
                      ₹{selectedVariant.price.toLocaleString()}
                    </span>
                    <span className="text-xl sm:text-2xl text-muted-foreground line-through fw-body">
                      ₹{(
                        (selectedVariant.mrp ?? product.price * selectedVariant.quantity)
                      ).toLocaleString()}
                    </span>
                    {selectedVariantUnit != null && (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs fw-cta bg-brand-accent-500/10 text-brand-accent-600 border border-brand-accent-200">
                        ₹{selectedVariantUnit}/unit
                      </span>
                    )}
                  </>
                ) : product.discount_price ? (
                  <>
                    <span
                      className="font-numeric font-semibold text-3xl tracking-tight text-[var(--brand-plum)] sm:text-4xl"
                    >
                      ₹{product.discount_price.toLocaleString()}
                    </span>
                    <span className="text-xl sm:text-2xl text-muted-foreground line-through fw-body">
                      ₹{product.price.toLocaleString()}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs fw-cta bg-brand-accent-500/10 text-brand-accent-600 border border-brand-accent-200">
                      {discountPercentage}% OFF
                    </span>
                  </>
                ) : (
                  <span className="text-4xl sm:text-5xl font-semibold text-foreground tracking-tight">
                    ₹{product.price?.toLocaleString() || "N/A"}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[10.5px] text-[var(--brand-ink)]/65">
                Inclusive of all taxes · {shippingSummary} across India
              </p>
              {matchingOffers.length > 0 && (
                <div className="mt-4">
                  <OfferDealCarousel mode="product" offers={matchingOffers}
                    productQuantity={quantity}
                    onBuy={buyBundleOffer} />
                </div>
              )}
            </motion.div>

            {/* Low-stock urgency */}
            {typeof product.stock === "number" &&
              product.stock > 0 &&
              product.stock <= 10 && (
                <div className="mb-6">
                  <p className="mb-2 text-xs text-[var(--brand-ink)]/70">
                    Only{" "}
                    <strong className="fw-heading text-[var(--brand-plum)]">
                      {product.stock} items
                    </strong>{" "}
                    left in stock
                  </p>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--brand-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand-mauve)]"
                      style={{
                        width: `${Math.max(8, Math.min(100, (product.stock / 10) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

            <div className="hairline mb-6" />

            {/* Color Picker */}
            <ColorPicker
              colors={(product.colors ?? []) as ColorItem[]}
              selectedColor={selectedColor}
              onSelect={setSelectedColor}
            />

            {/* TODO: QuantitySelector - may be used in future for custom quantity selection */}
            {/*
            <QuantitySelector
              quantity={selectedVariant ? selectedVariant.quantity : quantity}
              stock={product.stock || 10}
              locked={!!selectedVariant}
              onIncrement={handleIncrement}
              onDecrement={handleDecrement}
            />
            */}

            {/* Action Buttons */}
            <ActionButtons
              loading={loading}
              wishlistLoading={wishlistLoading}
              isWishlisted={!!isWishlisted}
              stock={product.stock ?? 0}
              quantity={selectedVariant ? selectedVariant.quantity : quantity}
              quantityLocked={!!selectedVariant}
              onIncrement={handleIncrement}
              onDecrement={handleDecrement}
              onAddToCart={handleAddToCart}
              onWishlist={handleWishlist}
              onBuyNow={handleBuyNow}
              topChildren={
                hasVariants && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.55 }}
                    className="mb-6"
                  >
                    <p className="text-sm fw-heading text-foreground mb-3">
                      Special Offers <span className="text-xs font-normal text-muted-foreground">— applies to Buy Now</span>
                    </p>
                    <VariantSelector
                      variants={product.variants ?? []}
                      selectedVariant={selectedVariant}
                      productStock={product.stock ?? 0}
                      onSelect={handleSelectVariant}
                    />
                  </motion.div>
                )
              }
            />

            <DeliveryCheck
              productId={product._id}
              quantity={selectedVariant ? selectedVariant.quantity : quantity}
              estimatedDelivery={product.estimated_delivery_time}
            />

            </div>
          </motion.div>
        </div>

        {/* ── Compact description, just below the purchase area ── */}
        {product.description && (
          <div className="mt-8 border-t border-[var(--brand-gold)]/20 pt-6 lg:mt-10">
            <p className="eyebrow">Description</p>
            <p className="mt-2 max-w-3xl whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--brand-ink)]/75">
              {product.description}
            </p>
          </div>
        )}
      </section>

      {/* ── Personalized section ── */}
      {product?.isPersonalized && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
          <Personalized />
        </div>
      )}

      {/* ── Gift Images Gallery ── */}
      {product.giftImages && product.giftImages.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="bg-background rounded-2xl border border-border p-8 md:p-12 shadow-sm"
          >
            <div className="flex items-center gap-3 mb-6">
              <motion.div
                animate={{ rotate: [0, 8, -8, 0] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              >
                <Package size={24} className="text-brand-600" strokeWidth={1.5} />
              </motion.div>
              <h2 className="text-2xl sm:text-3xl fw-heading text-foreground tracking-tight">
                Gift Presentation
              </h2>
            </div>
            <div className="h-px bg-gradient-to-r from-brand-200/50 via-brand-300/30 to-transparent mb-6" />
            <p className="text-sm text-muted-foreground fw-body mb-6">
              Beautifully wrapped gift options for your loved ones
            </p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {product.giftImages.map((img, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, scale: 0.9 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.08, duration: 0.4 }}
                  className="relative aspect-square rounded-xl overflow-hidden group cursor-pointer shadow-md border-2 border-border"
                >
                  <img
                    src={img}
                    alt={`${product.name} gift presentation ${index + 1}`}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>
      )}

      {/* ── Product FAQs ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8">
        <ProductFaqSection productId={product._id} />
      </div>

      {/* ── Related Products ── */}
      <div className="mb-12">
        <RelatedProducts
          id={product._id}
          subCategory={(product.subCategory ?? []).map((c) => c._id)}
        />
      </div>

      {/* ── Reviews ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        <ProductReviews productId={product._id} />
      </div>

      {/* ── Mobile purchase bar, in place of the tab bar ── */}
      <ProductPurchaseBar
        price={displayPrice}
        mrp={displayMrp}
        colors={(product.colors ?? []) as ColorItem[]}
        selectedColor={selectedColor}
        onSelectColor={setSelectedColor}
        onAddToCart={() => void handleAddToCart()}
        onBuyNow={() => void handleBuyNow()}
        loading={loading}
        outOfStock={(product.stock ?? 0) <= 0}
      />
    </div>
  );
}
