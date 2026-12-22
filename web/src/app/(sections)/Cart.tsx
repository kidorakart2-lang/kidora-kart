"use client";

import { useState, useEffect, useMemo } from "react";
import { getAuthToken } from "@/lib/cookies";
import { toast } from "sonner";
import { useDispatch, useSelector } from "react-redux";
import {
  addToCart,
  updateFullCart,
  updateQuantity as updateCartQuantity,
  removeFromCart,
} from "@/redux/features/cart";
import { useCartView, type CartViewResponse } from "@/lib/useCart";
import { useProductsByIds } from "@/lib/useProduct";
import { useCheckoutConfig } from "@/lib/useCheckoutConfig";
import type { ProductData } from "@/types";
import type { RootState } from "@/redux/store/store";
import type { CartSliceItem } from "@/redux/features/cart";
import OfferDealCarousel, { type OfferDeal, type OfferDealProduct } from "@/components/promotion/OfferDealCarousel";

import CartItemRow from "@/components/cart/CartItemRow";
import CartEmptyState from "@/components/cart/CartEmptyState";
import CartSkeleton from "@/components/cart/CartSkeleton";
import OrderSummaryPanel from "@/components/cart/OrderSummaryPanel";
import LoadingOverlay from "@/components/comman/LoadingOverlay";
import { motion } from "motion/react";

/* ── Types ──────────────────────────────────────────────────────────── */
export interface CartApiItem {
  _id: string;
  product: ProductData;
  quantity: number;
  color: { _id: string; code: string; name: string };
}

interface CartApiData {
  items: CartApiItem[];
  totalPrice: number;
  totalItems: number;
}

interface CartApiResponse {
  _data?: CartApiData;
}

function serverItemToSlice(item: CartApiItem): CartSliceItem {
  return {
    productId: item.product._id as string ?? "",
    slug: item.product.slug as string ?? null,
    quantity: item.quantity ?? 1,
    colorId: (item.color?._id as string) ?? null,
    isGuest: false,
  };
}

export default function Cart({ cart }: { cart: CartApiResponse | null }) {
  const [loading, setLoading] = useState(false);
  const [hasMounted, setHasMounted] = useState(false);
  const dispatch = useDispatch();
  const cartQuery = useCartView(cart?._data as CartViewResponse | undefined);
  const serverCartData = cartQuery.data !== undefined ? cartQuery.data : cart?._data ?? null;
  const reduxCartItems = useSelector(
    (state: RootState) => state.cart?.cartItems ?? []
  );
  const authIsLogin = useSelector((state: RootState) => state.auth.isLogin);
  const authUserId = useSelector((state: RootState) => state.auth.details?._id);

  useEffect(() => setHasMounted(true), []);

  // Collect unique product IDs from Redux cart items for guest batch fetch
  const guestIds = useMemo(() => {
    if (serverCartData || reduxCartItems.length === 0) return [];
    return [...new Set(reduxCartItems.map((item) => item.productId).filter(Boolean))];
  }, [serverCartData, reduxCartItems]);

  const { productMap, isLoading: guestProductsLoading } = useProductsByIds(guestIds);

  useEffect(() => {
    if (serverCartData) {
      const items = serverCartData.items ?? [];
      dispatch(updateFullCart({
        items: items.map(serverItemToSlice),
        totalPrice: serverCartData.totalPrice,
        totalItems: serverCartData.totalItems,
      }));
    }
  }, [serverCartData, dispatch]);

  const effectiveCart: CartApiResponse | null = useMemo(() => {
    if (serverCartData) return { _data: serverCartData };

    if (reduxCartItems.length === 0) return null;

    if (guestProductsLoading) return null;

    const items = reduxCartItems.map((item) => {
      const fetched = item.productId ? productMap.get(item.productId) : undefined;
      const product = fetched ?? {
        _id: item.productId,
        name: "",
        image: "/placeholder.svg",
        price: 0,
        slug: item.slug ?? "",
        stock: 0,
      } as ProductData;

      const colors = (fetched?.colors ?? []) as Array<{
        _id: string;
        name: string;
        code: string;
      }>;
      const color = (fetched?.colors ?? []).find((c) => c._id === item.colorId);
      return {
        _id: `${item.productId}_${item.colorId ?? ""}`,
        product: {
          _id: item.productId,
          name: product.name,
          image: product.image ?? "/placeholder.svg",
          price: product.price,
          discount_price: product.discount_price,
          slug: product.slug,
          stock: product.stock ?? 0,
          colors: fetched?.colors ?? [],
        } as ProductData,
        quantity: item.quantity,
        color: {
          _id: item.colorId ?? "",
          code: color?.code ?? "#000",
          name: color?.name ?? "",
        },
      } as CartApiItem;
    });

    const totalPrice = items.reduce(
      (sum, i) => sum + (i.product.discount_price || i.product.price) * i.quantity, 0
    );

    return {
      _data: {
        items,
        totalPrice,
        totalItems: items.reduce((sum, i) => sum + i.quantity, 0),
      },
    };
    // ponytail: productMap + guestProductsLoading MUST be deps — without them
    // the memo is computed once while loading (returns null) and stays cached,
    // so the guest cart renders the empty state after products arrive.
  }, [serverCartData, reduxCartItems, guestProductsLoading, productMap]);

  const hasServerData = Boolean(serverCartData);
  const isGuestView = !hasServerData && reduxCartItems.length > 0;

  const updateQuantity = async (id: string, newQuantity: number) => {
    if (newQuantity < 1) return;

    if (isGuestView) {
      const [productId, colorId] = id.split("_");
      dispatch(updateCartQuantity({ productId, quantity: newQuantity, colorId: colorId || null }));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/website/cart/items/update/${id}`, {
        body: JSON.stringify({ quantity: newQuantity }),
        headers: {
          Authorization: `Bearer ${getAuthToken()}`,
          "Content-Type": "application/json",
        },
        method: "put",
      });
      const updatedCart = await response.json();
      if (!response.ok || !updatedCart._status) {
        throw new Error(updatedCart._message || "Failed to update cart");
      }
      await cartQuery.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update cart");
    } finally {
      setLoading(false);
    }
  };

  const removeItem = async (id: string) => {
    if (isGuestView) {
      const [productId, colorId] = id.split("_");
      dispatch(removeFromCart({ productId, colorId: colorId || null }));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/website/cart/items/remove/${id}`, {
        body: JSON.stringify({ itemId: id }),
        headers: {
          Authorization: `Bearer ${getAuthToken()}`,
          "Content-Type": "application/json",
        },
        method: "put",
      });
      const updatedCart = await response.json();
      if (!response.ok || !updatedCart._status) {
        throw new Error(updatedCart._message || "Failed to remove item from cart");
      }
      await cartQuery.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove item from cart");
    } finally {
      setLoading(false);
    }
  };

  const subtotal = effectiveCart?._data?.totalPrice || 0;
  // The server quote applies automatic offers, so the cart shows the same
  // discount and delivery fee that checkout will charge.
  const { data: checkoutConfig } = useCheckoutConfig();
  const [cartQuote, setCartQuote] = useState<{
    key: string;
    discount: number;
    shipping: number | null;
    total: number | null;
    offerLabel: string;
    offers: string[];
  } | null>(null);
  const [quoteError, setQuoteError] = useState<{ key: string; message: string } | null>(null);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [bundleOffers, setBundleOffers] = useState<OfferDeal[]>([]);
  const [addingOfferProduct, setAddingOfferProduct] = useState<string | null>(null);
  const quoteLines = useMemo(
    () => (effectiveCart?._data?.items ?? [])
      .filter((item) => item.color?._id)
      .map((item) => ({ productId: item.product._id, colorId: item.color._id, quantity: item.quantity })),
    [effectiveCart],
  );
  const quoteKey = JSON.stringify([quoteLines, authIsLogin, authUserId]);
  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    fetch("/api/website/offers", {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => {
        if (!active || !body?._status) return;
        setBundleOffers((body._data?.offers ?? []).filter((offer: OfferDeal) =>
          (offer.kind === "buy_x_get_y" || offer.kind === "bundle") && offer.products?.length,
        ));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [authIsLogin, authUserId]);

  const addOfferProduct = async (product: OfferDealProduct) => {
    if (addingOfferProduct || !product.colorId) return;
    const alreadyInCart = (effectiveCart?._data?.items ?? []).filter((item) => item.product._id === product.id)
      .reduce((total, item) => total + item.quantity, 0);
    if (alreadyInCart >= Math.min(10, product.stock)) {
      toast.error("This item has reached its cart limit");
      return;
    }
    setAddingOfferProduct(product.id);
    const token = getAuthToken();
    const input = { productId: product.id, slug: product.slug, colorId: product.colorId, quantity: 1 };
    try {
      if (token) {
        const response = await fetch("/api/website/cart/add", {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(input),
        });
        const body = await response.json();
        if (!response.ok || !body?._status) throw new Error(body?._message || "Could not add this item");
        await cartQuery.refetch();
      } else {
        dispatch(addToCart({ ...input, isGuest: true }));
      }
      toast.success(`${product.name} added to your cart`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add this item");
    } finally {
      setAddingOfferProduct(null);
    }
  };
  useEffect(() => {
    setCartQuote(null);
    setQuoteError(null);
    if (!quoteLines.length) {
      return;
    }
    let active = true;
    const token = getAuthToken();
    fetch("/api/website/checkout/quote", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
      body: JSON.stringify({ purchaseType: "cart", items: quoteLines }),
    })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.success || !body.quote) {
          throw new Error(body?.message || "Could not calculate your order total.");
        }
        return body;
      })
      .then((body) => {
        if (!active) return;
        const quote = body.quote as {
          pricing: { promoDiscountPaise: number; deliveryFeePaise: number; totalPaise: number };
          promotion: { code: string; title?: string; kind?: string; autoApplied?: boolean } | null;
          offers?: { code: string; title?: string; kind?: string; autoApplied?: boolean }[];
        };
        const labelFor = (offer: { code: string; title?: string; kind?: string; autoApplied?: boolean }) =>
          offer.title || offer.code;
        const applied = quote.promotion;
        const autoOffers = (quote.offers ?? [])
          .filter((offer) => offer.kind === "first_order" || offer.kind === "buy_x_get_y" || offer.kind === "bundle")
          .map(labelFor);
        setCartQuote({
          key: quoteKey,
          discount: quote.pricing.promoDiscountPaise / 100,
          shipping: quote.pricing.deliveryFeePaise / 100,
          total: quote.pricing.totalPaise / 100,
          offerLabel: applied ? labelFor(applied) : "",
          offers: autoOffers,
        });
      })
      .catch((error: unknown) => {
        if (active) setQuoteError({ key: quoteKey, message: error instanceof Error ? error.message : "Could not calculate your order total." });
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, quoteRetry]);

  const currentQuote = cartQuote?.key === quoteKey ? cartQuote : null;
  const currentQuoteError = quoteError?.key === quoteKey ? quoteError.message : null;
  const discountAmount = currentQuote?.discount ?? 0;
  const shipping = currentQuote?.shipping ?? null;
  const estimatedTotal = currentQuote?.total ?? null;

  const isGuestHydrating =
    !hasServerData && reduxCartItems.length > 0 && guestProductsLoading;

  if (!hasMounted) return <CartSkeleton itemCount={3} />;

  if (cartQuery.isFetching && !serverCartData && getAuthToken()) {
    return <CartSkeleton itemCount={Math.max(reduxCartItems.length, 2)} />;
  }

  if (cartQuery.isError && !serverCartData && getAuthToken()) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-5 text-center">
        <p role="alert" className="text-sm text-destructive">We couldn’t load your cart. Please try again.</p>
        <button type="button" onClick={() => void cartQuery.refetch()} className="btn-gold min-h-11 px-6">Retry</button>
      </div>
    );
  }

  if (!effectiveCart) {
    if (isGuestHydrating) {
      return <CartSkeleton itemCount={reduxCartItems.length} />;
    }
    return <CartEmptyState />;
  }

  if (!effectiveCart._data?.items?.length) return <CartEmptyState />;

  return (
    <>
      <div className="min-h-screen bg-white py-10 md:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="mb-8"
          >
            <p className="eyebrow mb-2">
              <span className="mr-2">✦</span>
              Your selection
            </p>
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--brand-gold)]/25 pb-4">
              <div className="flex items-center gap-3">
                <h1 className="display-heading text-3xl sm:text-4xl">
                  Shopping Cart
                </h1>
                <span className="inline-flex size-7 items-center justify-center rounded-full border border-[var(--brand-gold)]/45 text-[12px] text-[var(--brand-gold-dark)]">
                  {effectiveCart?._data?.totalItems || 0}
                </span>
              </div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--brand-ink)]/65">
                {effectiveCart?._data?.totalItems || 0}{" "}
                {effectiveCart?._data?.totalItems === 1 ? "item" : "items"} in your bag
              </p>
            </div>
          </motion.div>

          {(effectiveCart?._data?.items?.length ?? 0) > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Cart Items */}
              <div className="lg:col-span-2 space-y-4">
                {effectiveCart?._data?.items.map((item, index) => (
                  <motion.div
                    key={item._id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05, duration: 0.35 }}
                  >
                    <CartItemRow
                      item={item}
                      loading={loading}
                      maxQuantity={Math.min(
                        item.product.stock ?? 0,
                        Math.max(0, 10 - ((effectiveCart._data?.items ?? [])
                          .filter((other) => other.product._id === item.product._id && other._id !== item._id)
                          .reduce((total, other) => total + other.quantity, 0))),
                      )}
                      onUpdateQuantity={updateQuantity}
                      onRemove={removeItem}
                    />
                  </motion.div>
                ))}
                {bundleOffers.length > 0 && (
                  <OfferDealCarousel mode="cart" offers={bundleOffers}
                    currentCount={(offer) => (effectiveCart?._data?.items ?? []).reduce((total, item) =>
                      offer.eligibleProductIds.includes(item.product._id) ? total + item.quantity : total, 0)}
                    onAdd={(product) => void addOfferProduct(product)}
                    busyProductId={addingOfferProduct} />
                )}
              </div>

              {/* Order Summary */}
              <OrderSummaryPanel
                subtotal={subtotal}
                discountAmount={discountAmount}
                shipping={shipping}
                freeDeliveryThreshold={checkoutConfig?.display.freeDeliveryThreshold}
                estimatedTotal={estimatedTotal}
                offerLabel={currentQuote?.offerLabel}
                availableOffers={currentQuote?.offers}
                quoteError={currentQuoteError}
                onRetryQuote={() => setQuoteRetry((retry) => retry + 1)}
              />
            </div>
          )}
        </div>
      </div>

      <LoadingOverlay hidden={loading} />
    </>
  );
}
