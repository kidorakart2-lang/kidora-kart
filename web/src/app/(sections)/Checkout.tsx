"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDispatch, useSelector } from "react-redux";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, BadgePercent, Check, Sparkles, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import ShippingAddressForm from "@/components/checkout/ShippingAddressForm";
import GiftOptions from "@/components/checkout/GiftOptions";
import WhatsAppSignIn from "@/components/comman/WhatsAppSignIn";
import GoogleLoginBtn from "@/components/comman/GoogleLoginBtn";
import { useUserProfile } from "@/lib/useProfile";
import { usePincodeLookup } from "@/lib/usePincodeLookup";
import { detectLocation, isGeolocationSupported } from "@/lib/geolocation";
import { loadSavedLocation, saveLocation } from "@/lib/deliveryLocation";
import {
  createCheckoutQuote, readCheckoutIntent, saveCheckoutIntent, submitCheckoutIntent,
  type CheckoutPayment, type CheckoutPaymentMethod, type CheckoutQuote, type CheckoutQuoteLine,
} from "@/lib/checkoutService";
import { verifyPayment } from "@/lib/orderService";
import { openRazorpay } from "@/lib/open-razorpay";
import { cartKeys, useCartView } from "@/lib/useCart";
import { orderKeys } from "@/lib/useOrders";
import { removeFromCart, setBuyNowItem } from "@/redux/features/cart";
import type { RootState } from "@/redux/store/store";
import type { CheckoutFormData, UserDetails } from "@/types";

const blankDraft: CheckoutFormData = {
  shippingAddress: { fullName: "", phone: "", email: "", street: "", area: "", city: "", state: "", pincode: "", landmark: "", instructions: "" },
  notes: "", isGift: false, giftMessage: "", giftWrap: false, couponCode: "", isPersonalizedName: "",
};
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const deliveryDate = new Intl.DateTimeFormat("en-IN", { weekday: "short", month: "long", day: "numeric", timeZone: "Asia/Kolkata" });

const errorDetails = (error: unknown) => {
  const detail = error as { code?: string; message?: string; response?: { data?: { code?: string; message?: string } } };
  return detail?.response?.data ?? { code: detail?.code, message: detail?.message };
};

function addressFromProfile(profile?: UserDetails | null) {
  return {
    fullName: profile?.name === "Customer" ? "" : profile?.name ?? "",
    phone: String(profile?.mobile ?? ""),
    email: profile?.email ?? "",
    street: profile?.address?.street ?? "",
    area: profile?.address?.area ?? "",
    city: profile?.address?.city ?? "",
    state: profile?.address?.state ?? "",
    pincode: String(profile?.address?.pincode ?? ""),
    landmark: "",
    instructions: profile?.address?.instructions ?? "",
  };
}

export default function Checkout() {
  const router = useRouter();
  const params = useSearchParams();
  const purchaseType = params.get("type") === "direct" ? "direct" : "cart";
  const incoming = params.get("intent");
  const selectedOfferCode = params.get("offer")?.trim().toUpperCase() ?? "";
  const storageKey = "ratnavya-checkout:" + purchaseType;
  const dispatch = useDispatch();
  const cache = useQueryClient();
  const guestCart = useSelector((state: RootState) => state.cart.cartItems);
  const buyNow = useSelector((state: RootState) => state.cart.buyNowItem);
  const { data: profile, isLoading: checkingSession } = useUserProfile();
  const serverCart = useCartView();

  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<CheckoutFormData>(blankDraft);
  const [method, setMethod] = useState<CheckoutPaymentMethod>("online");
  const [promoText, setPromoText] = useState("");
  const [intentId, setIntentId] = useState<string | null>(null);
  const [reviewedLines, setReviewedLines] = useState<CheckoutQuoteLine[] | null>(null);
  const [reviewedQuote, setReviewedQuote] = useState<CheckoutQuote | null>(null);
  const [payment, setPayment] = useState<CheckoutPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const resumed = useRef<string | null>(null);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    async function restore() {
      let savedIntent = incoming;
      try {
        const storage = sessionStorage.getItem(storageKey) ?? sessionStorage.getItem("checkoutOrderData");
        const saved = storage ? JSON.parse(storage) : null;
        if (saved?.draft?.shippingAddress || saved?.shippingAddress) {
          const value = saved?.draft ?? saved;
          const couponCode = selectedOfferCode || value.couponCode || "";
          setDraft({ ...blankDraft, ...value, couponCode, shippingAddress: { ...blankDraft.shippingAddress, ...value.shippingAddress } });
          setPromoText(couponCode);
        } else if (purchaseType === "direct") {
          if (selectedOfferCode) {
            setDraft((previous) => ({ ...previous, couponCode: selectedOfferCode }));
            setPromoText(selectedOfferCode);
          }
          const name = sessionStorage.getItem("personalizedName");
          if (name) setDraft((previous) => ({ ...previous, isPersonalizedName: name }));
        }
        if (saved?.method === "cod") setMethod("cod");
        if (!selectedOfferCode) savedIntent ||= typeof saved?.intentId === "string" ? saved.intentId : null;
      } catch {
        // The checkout can also use the server intent when storage is unavailable.
      }
      if (!savedIntent) {
        setReady(true);
        return;
      }
      try {
        const intent = await readCheckoutIntent(savedIntent, abort.signal);
        if (abort.signal.aborted) return;
        setIntentId(savedIntent);
        setReviewedLines(intent.items);
        setMethod(intent.paymentMethod);
        setPromoText(intent.promoCode ?? "");
        setDraft({
          shippingAddress: intent.shippingAddress, notes: intent.notes ?? "",
          giftWrap: Boolean(intent.giftWrap), isGift: Boolean(intent.isGift), giftMessage: intent.giftMessage ?? "",
          couponCode: intent.promoCode ?? "", isPersonalizedName: intent.personalizedName ?? "",
        });
      } catch (failure) {
        if (abort.signal.aborted) return;
        const { code, message } = errorDetails(failure);
        if (code === "INTENT_EXPIRED") setIntentId(null);
        setError(message ?? "We couldn't restore the checkout. Review your order to continue.");
      } finally {
        if (!abort.signal.aborted) setReady(true);
      }
    }
    void restore();
    return () => abort.abort();
  }, [incoming, purchaseType, selectedOfferCode, storageKey]);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ draft, method, intentId }));
    } catch {
      // The server intent still survives an OAuth redirect.
    }
  }, [draft, intentId, method, ready, storageKey]);

  const isSignedIn = Boolean(profile?._id && !needsSignIn);
  const showSignIn = Boolean(ready && !checkingSession && intentId && !isSignedIn);
  useEffect(() => { if (showSignIn) statusHeading.current?.focus(); }, [showSignIn]);

  // Keep the saved location in step with what checkout has confirmed.
  useEffect(() => {
    const address = draft.shippingAddress;
    if (!/^[1-9]\d{5}$/.test(address.pincode) || !address.city || !address.state) return;
    const stored = loadSavedLocation();
    if (stored && stored.pincode === address.pincode && stored.area && !address.area) return;
    saveLocation({
      pincode: address.pincode,
      city: address.city,
      state: address.state,
      area: address.area,
    });
  }, [draft.shippingAddress]);

  const profileId = profile?._id;
  // Empty fields are filled from the profile first, then from the delivery
  // location saved on the product page. Typed values are never overwritten.
  useEffect(() => {
    if (!ready || intentId) return;
    const defaultAddress = profile ? addressFromProfile(profile) : blankDraft.shippingAddress;
    const saved = loadSavedLocation();
    const fallback = saved
      ? {
          ...defaultAddress,
          pincode: defaultAddress.pincode || saved.pincode,
          area: defaultAddress.area || saved.area,
          city: defaultAddress.city || saved.city,
          state: defaultAddress.state || saved.state,
        }
      : defaultAddress;
    setDraft((previous) => ({
      ...previous,
      shippingAddress: Object.fromEntries(Object.entries(fallback).map(([key, value]) =>
        [key, previous.shippingAddress[key as keyof typeof fallback] || value],
      )) as CheckoutFormData["shippingAddress"],
    }));
  }, [profile, profileId, intentId, ready]);

  const lines = useMemo<CheckoutQuoteLine[]>(() => {
    if (reviewedLines) return reviewedLines;
    if (purchaseType === "direct") return buyNow.productId && buyNow.colorId ? [{
      productId: buyNow.productId, colorId: buyNow.colorId, quantity: buyNow.quantity,
      ...(buyNow.variantId ? { variantId: buyNow.variantId } : {}),
    }] : [];
    if (isSignedIn) {
      return (serverCart.data?.items ?? []).flatMap((item) => item.product?._id && item.color?._id
        ? [{ productId: item.product._id, colorId: item.color._id, quantity: item.quantity }]
        : []);
    }
    return guestCart.flatMap((item) => item.productId && item.colorId
      ? [{ productId: item.productId, colorId: item.colorId, quantity: item.quantity }] : []);
  }, [reviewedLines, purchaseType, buyNow, guestCart, isSignedIn, serverCart.data]);

  const waitingForServerCart = Boolean(
    purchaseType === "cart" && isSignedIn && serverCart.isFetching && !serverCart.data,
  );
  const serverCartFailed = Boolean(
    purchaseType === "cart" && isSignedIn && serverCart.isError && !serverCart.data,
  );

  const pin = draft.shippingAddress.pincode;
  const locality = usePincodeLookup(pin);
  useEffect(() => {
    const found = locality.data;
    if (!found || found.pincode !== pin || intentId) return;
    setDraft((previous) => {
      const address = previous.shippingAddress;
      if (address.pincode !== found.pincode) return previous;
      return { ...previous, shippingAddress: { ...address,
        area: address.area || found.area, city: address.city || found.city, state: address.state || found.state,
      } };
    });
  }, [locality.data, pin, intentId]);

  const lookupPending = /^[1-9]\d{5}$/.test(pin) && locality.isDebouncing;
  const lookupPin = /^[1-9]\d{5}$/.test(pin) ? locality.pincode : "";
  const quoteResult = useQuery({
    queryKey: ["checkout", "quote", profileId, purchaseType, lines, lookupPin, method, draft.giftWrap, draft.couponCode],
    queryFn: ({ signal }) => createCheckoutQuote({
      items: lines, purchaseType, paymentMethod: method, giftWrap: draft.giftWrap,
      promoCode: draft.couponCode || undefined, pincode: lookupPin || undefined,
    }, signal),
    enabled: ready && !checkingSession && !waitingForServerCart && !serverCartFailed && !lookupPending && lines.length > 0,
    staleTime: 60_000, retry: false, refetchOnWindowFocus: false,
  });
  const quote = intentId ? reviewedQuote ?? quoteResult.data : quoteResult.data;

  function updateAddress(field: keyof CheckoutFormData["shippingAddress"], value: string) {
    setDraft((previous) => ({ ...previous, shippingAddress: { ...previous.shippingAddress, [field]: value } }));
    setError("");
  }

  async function useLocation() {
    if (detecting) return;
    setDetecting(true);
    setNotice("");
    const result = await detectLocation();
    setDetecting(false);
    if (!result.ok) {
      setNotice(result.reason === "denied" ? "Location permission was declined. Enter your address or PIN code below."
        : "We couldn't fill your address from your location. Enter it below or use your PIN code.");
      return;
    }
    const { address } = result;
    setDraft((previous) => ({ ...previous, shippingAddress: {
      ...previous.shippingAddress,
      pincode: previous.shippingAddress.pincode || address.pincode || "",
      area: previous.shippingAddress.area || address.area || "",
      city: previous.shippingAddress.city || address.city || "",
      state: previous.shippingAddress.state || address.state || "",
    } }));
    setNotice("Review the details below and add your house or flat number.");
  }

  function releaseIntent() {
    setIntentId(null);
    setReviewedQuote(null);
    setPayment(null);
    resumed.current = null;
    try { sessionStorage.removeItem(storageKey); } catch {}
    if (incoming) window.history.replaceState(null, "", "/checkout?type=" + purchaseType);
    void cache.invalidateQueries({ queryKey: ["checkout", "quote"] });
  }

  function confirmed(orderId: string) {
    try {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem("checkoutOrderData");
      if (purchaseType === "direct") sessionStorage.removeItem("personalizedName");
    } catch {}
    if (purchaseType === "direct") {
      dispatch(setBuyNowItem({ productId: null, slug: null, quantity: 1, colorId: null }));
    } else {
      for (const item of guestCart.filter((line) => line.isGuest && lines.some((paid) => paid.productId === line.productId && paid.colorId === line.colorId))) {
        dispatch(removeFromCart({ productId: item.productId, colorId: item.colorId }));
      }
    }
    void cache.invalidateQueries({ queryKey: cartKeys.all });
    void cache.invalidateQueries({ queryKey: orderKeys.all });
    router.replace("/order-success?orderId=" + encodeURIComponent(orderId));
  }

  async function pay(result: CheckoutPayment) {
    if (result.payment.alreadyPaid) return confirmed(result.orderId);
    const address = draft.shippingAddress;
    await openRazorpay({
      key: result.payment.keyId, order_id: result.payment.razorpayOrderId,
      amount: result.payment.amountPaise, currency: result.payment.currency, name: "Ratnavya",
      description: result.orderId,
      prefill: { name: address.fullName, contact: address.phone, ...(address.email ? { email: address.email } : {}) },
      theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--brand-plum").trim() },
      handler: async (data: Record<string, unknown>) => {
        setBusy(true);
        try {
          const response = await verifyPayment({ ...data, orderId: result.orderId });
          if (!response.success) throw new Error(response.message);
          confirmed(result.orderId);
        } catch (failure) {
          const details = errorDetails(failure);
          setError(details.message ?? "We couldn't verify your payment. Check this order before retrying.");
        } finally {
          setBusy(false);
        }
      },
      modal: { ondismiss: () => { setNotice("Your order is saved. You can continue payment below."); setBusy(false); } },
    });
  }

  async function resume(id: string, autoOpen = true) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await submitCheckoutIntent(id);
      setPayment(result);
      if (autoOpen || result.payment.alreadyPaid) await pay(result);
    } catch (failure) {
      const { code, message } = errorDetails(failure);
      setError(message ?? "We couldn't continue your checkout. Please try again.");
      if (code === "SIGN_IN_REQUIRED") setNeedsSignIn(true);
      if (["QUOTE_CHANGED", "INTENT_EXPIRED", "PROMO_NOT_ELIGIBLE", "PROMO_LIMIT_REACHED", "PROMO_RESERVATION_EXPIRED", "PRODUCT_UNAVAILABLE", "PRODUCT_LIMIT_EXCEEDED"].includes(code ?? "")) releaseIntent();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const resumeAfterSignIn = useEffectEvent((id: string) => void resume(id));
  useEffect(() => {
    if (!ready || !intentId || !isSignedIn || checkingSession || resumed.current === intentId) return;
    resumed.current = intentId;
    resumeAfterSignIn(intentId);
  }, [ready, intentId, isSignedIn, checkingSession]);

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !quote || quoteResult.isFetching) return;
    if (Date.parse(quote.expiresAt) <= Date.now()) {
      setError("The quote expired. Review the updated total before continuing.");
      void quoteResult.refetch();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await saveCheckoutIntent(quote.quoteId, draft);
      setReviewedQuote(quote);
      setReviewedLines(lines);
      setIntentId(saved.intentId);
    } catch (failure) {
      const { code, message } = errorDetails(failure);
      setError(message ?? "We couldn't save your checkout. Please try again.");
      if (code === "QUOTE_CHANGED") void quoteResult.refetch();
    } finally {
      setBusy(false);
    }
  }

  const pinFeedback = locality.isFetching || lookupPending ? "Looking up this PIN code…"
    : locality.data ? "Review the locality, city and state."
    : locality.isError || (locality.isSuccess && locality.data === null) ? "Enter your locality, city and state manually." : undefined;
  const delivery = quote?.delivery;
  const eligibleDelivery = delivery?.status === "available" || (delivery?.status === "unavailable" && quote?.allowUncheckedDelivery);
  const feedback = error || (!intentId && quoteResult.isError ? errorDetails(quoteResult.error).message : "");
  const codSelected = quote?.payment.method === "cod";
  const heading = intentId ? (showSignIn ? "Sign in to place your order" : "Complete your payment") : "Checkout";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
      <Link href={purchaseType === "cart" ? "/cart" : "/category/shop-by-category"}
        className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-[var(--brand-plum)]">
        <ArrowLeft aria-hidden="true" size={16} /> {purchaseType === "cart" ? "Back to cart" : "Continue shopping"}
      </Link>
      <h1 className="display-heading mb-6 text-3xl md:text-4xl">{heading}</h1>
      {!ready || checkingSession || waitingForServerCart ? <p role="status">Loading checkout…</p> : serverCartFailed && !intentId ? (
        <div className="space-y-4">
          <p role="alert" className="text-sm text-destructive">We couldn’t load your saved cart.</p>
          <Button type="button" variant="outline" onClick={() => void serverCart.refetch()}>Retry</Button>
          <Button asChild variant="ghost"><Link href="/cart">Back to cart</Link></Button>
        </div>
      ) : lines.length === 0 && !intentId ? (
        <div className="space-y-4">
          <p>Your checkout is empty.</p>
          <Button asChild variant="outline"><Link href="/category/shop-by-category">Browse collections</Link></Button>
        </div>
      ) : (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)]">
          <aside className="min-w-0 self-start rounded-xl border border-[var(--brand-gold)]/25 p-4 sm:p-6 lg:col-start-2 lg:row-start-1">
            <h2 className="display-heading mb-4 text-xl">Order summary</h2>
            {quote ? <QuoteSummary quote={quote} /> : <p role="status" className="text-sm text-muted-foreground">{quoteResult.isError ? "Check your selections to view the order total." : "Calculating your total…"}</p>}
          </aside>

          <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
            {feedback && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{feedback}</p>}
            {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
            {intentId ? (
              <section className="space-y-5 rounded-xl border border-[var(--brand-gold)]/25 p-4 sm:p-6">
                {showSignIn ? (
                  <>
                    <h2 ref={statusHeading} tabIndex={-1} className="display-heading text-xl">Continue securely</h2>
                    <WhatsAppSignIn purpose="checkout" initialPhone={draft.shippingAddress.phone} keepCart
                      onComplete={() => { setNeedsSignIn(false); resumed.current = null; }} />
                    <GoogleLoginBtn returnTo={"/checkout?type=" + purchaseType + "&intent=" + encodeURIComponent(intentId)} />
                    <Button type="button" variant="ghost" className="min-h-11" onClick={releaseIntent}>Edit checkout</Button>
                  </>
                ) : (
                  <>
                    <h2 className="display-heading text-xl">
                      {payment ? <>Order <span className="font-numeric">{payment.orderId}</span></> : "Preparing your order"}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {busy ? "Please wait…" : payment ? "Your order is saved. Continue to payment to confirm it." : "Your checkout is saved. Continue when you’re ready."}
                    </p>
                    <Button type="button" className="btn-gold min-h-11 w-full" disabled={busy}
                      onClick={() => void resume(intentId)}>
                      {busy ? "Processing…" : "Continue to payment"}
                    </Button>
                    {payment && <Link href={"/order-track?orderId=" + encodeURIComponent(payment.orderId)} className="block text-center text-sm underline">View order status</Link>}
                  </>
                )}
              </section>
            ) : (
              <form onSubmit={placeOrder} className="space-y-4">
                <ShippingAddressForm value={draft.shippingAddress} onChange={updateAddress}
                  onUseSaved={profile?.address?.street ? () => setDraft((previous) => ({ ...previous, shippingAddress: addressFromProfile(profile) })) : undefined}
                  onDetectLocation={isGeolocationSupported() ? () => void useLocation() : undefined}
                  detectingLocation={detecting} pinFeedback={pinFeedback} />
                <GiftOptions isGift={draft.isGift} giftMessage={draft.giftMessage} giftWrap={draft.giftWrap} wrapFee={quote?.display.giftWrapFee}
                  onGiftChange={(isGift) => setDraft((previous) => ({ ...previous, isGift, giftWrap: isGift && previous.giftWrap }))}
                  onMessageChange={(giftMessage) => setDraft((previous) => ({ ...previous, giftMessage }))}
                  onWrapChange={(giftWrap) => setDraft((previous) => ({ ...previous, giftWrap }))} />
                <section aria-labelledby="offers-heading" className="space-y-3 rounded-xl border border-[var(--brand-gold)]/25 p-4 sm:p-6">
                  <div className="flex items-center gap-2">
                    <BadgePercent size={20} className="text-[var(--brand-gold-dark)]" aria-hidden="true" />
                    <h2 id="offers-heading" className="display-heading text-xl">Offers &amp; promo codes</h2>
                  </div>
                  {quote?.promotion && (
                    <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-[#b7cdb3] bg-[#eff7ed] px-3.5 py-3 text-[#244d2c] sm:px-4">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#dbead7]"><Check size={16} /></span>
                        <span className="min-w-0">
                          <span className="block text-[10px] font-bold uppercase tracking-[0.13em] text-[#49664a]">Offer applied</span>
                          <span className="block truncate text-sm font-semibold">{quote.promotion.title || quote.promotion.code}</span>
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#244d2c]">Save {money.format(quote.promotion.discount)}</span>
                    </div>
                  )}
                  <label htmlFor="checkout-promo" className="sr-only">Promo code</label>
                  <div className="flex flex-wrap gap-2">
                    <input id="checkout-promo" autoComplete="off" value={promoText} maxLength={32}
                      className="min-h-11 min-w-[9rem] flex-1 rounded-lg border px-3 text-base"
                      onChange={(event) => setPromoText(event.target.value)} placeholder="Enter a code" />
                    <Button type="button" variant="outline" className="min-h-11" disabled={!promoText.trim()}
                      onClick={() => setDraft((previous) => ({ ...previous, couponCode: promoText.trim().toUpperCase() }))}>Apply</Button>
                    {draft.couponCode && <Button type="button" variant="ghost" className="min-h-11"
                      onClick={() => { setPromoText(""); setDraft((previous) => ({ ...previous, couponCode: "" })); }}>Remove</Button>}
                  </div>
                  {quote?.offers.map((offer) => {
                    const applied = quote.promotion?.code === offer.code;
                    const automatic = offer.autoApplied || offer.kind === "first_order" || offer.kind === "buy_x_get_y" || offer.kind === "bundle";
                    return (
                      <button key={offer.code} type="button" disabled={automatic}
                        className={`flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${applied ? "border-[#a8c3a3] bg-[#eff7ed] text-[#244d2c]" : automatic ? "border-[#d8cba8] bg-[#faf6ec] text-[#413d32]" : "border-[var(--brand-gold)]/30 bg-white hover:bg-[var(--brand-cream)]"} disabled:cursor-default`}
                        onClick={automatic ? undefined : () => { setPromoText(offer.code); setDraft((previous) => ({ ...previous, couponCode: offer.code })); }}>
                        <span>{offer.title || offer.code}{automatic ? " · auto" : ""}</span>
                        <span>{applied ? "Applied" : "Save " + money.format(offer.discount)}</span>
                      </button>
                    );
                  })}
                </section>
                <fieldset className="space-y-3 rounded-xl border border-[var(--brand-gold)]/25 p-4 sm:p-6">
                  <legend className="display-heading px-1 text-xl">Payment</legend>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2">
                    <input type="radio" name="payment" checked={!codSelected && (quote !== undefined || method === "online")}
                      onChange={() => { setMethod("online"); setError(""); }} /> <span>Pay online</span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2">
                    <input type="radio" name="payment" className="mt-1" checked={Boolean(codSelected) || (!quote && method === "cod")}
                      disabled={quote?.payment.codAvailable === false} onChange={() => { setMethod("cod"); setError(""); }} />
                    <span>Cash on delivery
                      {quote?.payment.codAvailable && <span className="mt-1 block text-sm text-muted-foreground">
                        Pay {money.format(quote.display.codAdvance)} now and the balance on delivery.
                      </span>}
                      {quote?.payment.codAvailable === false && <span className="mt-1 block text-sm text-muted-foreground">
                        Available for orders over {money.format(quote.display.codAdvance)}.
                      </span>}
                    </span>
                  </label>
                  {quote && !quote.payment.minimumMet && <p role="alert" className="text-sm text-destructive">
                    The minimum payable amount is {money.format(quote.payment.minimum)}. Review your promotion or cart.
                  </p>}
                  <Button type="submit" className="btn-gold min-h-11 w-full" disabled={busy || lookupPending || quoteResult.isFetching || !quote || delivery?.pincode !== pin || !eligibleDelivery || !quote.payment.minimumMet}>
                    {busy ? "Saving…" : isSignedIn && quote ? "Place order · Pay " + money.format(quote.payment.display.dueNow) : "Place order"}
                  </Button>
                  {!isSignedIn && <p className="text-center text-sm text-muted-foreground">You’ll sign in with WhatsApp or Google to place your order.</p>}
                </fieldset>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function QuoteSummary({ quote }: { quote: CheckoutQuote }) {
  const amounts = quote.pricing.display;
  const estimated = quote.delivery.estimatedDate;
  return (
    <>
      <ul className="divide-y divide-[var(--brand-gold)]/20">
        {quote.items.map((line, index) => (
          <li key={line.productId + ":" + line.colorId + ":" + index} className="flex min-w-0 gap-3 py-3">
            <Image src={line.thumbnailUrl || "/placeholder.svg"} alt="" width={56} height={56}
              className="size-14 shrink-0 rounded-md object-cover" />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium">{line.name}</p>
              <p className="text-xs text-muted-foreground">{line.variantName ? line.variantName + " · " : ""}Qty {line.quantity}</p>
            </div>
            <span className="shrink-0 text-sm">{money.format(line.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-2 border-t pt-4 text-sm">
        <div className="flex justify-between gap-2"><dt>Subtotal</dt><dd>{money.format(amounts.subtotal)}</dd></div>
        {amounts.promoDiscount > 0 && <div className="flex justify-between gap-2"><dt>Promo discount</dt><dd>−{money.format(amounts.promoDiscount)}</dd></div>}
        {amounts.giftWrap > 0 && <div className="flex justify-between gap-2"><dt>Gift wrap</dt><dd>{money.format(amounts.giftWrap)}</dd></div>}
        <div className="flex justify-between gap-2"><dt>Delivery</dt><dd>{amounts.deliveryFee > 0 ? money.format(amounts.deliveryFee) : "Free"}</dd></div>
        <div className="flex justify-between gap-2 border-t pt-2 font-semibold"><dt>Total</dt><dd>{money.format(amounts.total)}</dd></div>
        {quote.payment.method === "cod" && <>
          <div className="flex justify-between gap-2"><dt>Pay now</dt><dd>{money.format(amounts.dueNow)}</dd></div>
          <div className="flex justify-between gap-2"><dt>Pay on delivery</dt><dd>{money.format(amounts.dueOnDelivery)}</dd></div>
        </>}
      </dl>
      <div className="mt-4 border-t pt-4" role="status">
        {estimated ? (
          <div className="flex items-center gap-3 rounded-lg border border-[var(--brand-gold)]/45 bg-[var(--brand-cream)] px-4 py-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--brand-gold)]/40 bg-white/70">
              <Truck className="h-5 w-5 text-[var(--brand-gold-dark)]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.16em] text-[var(--brand-ink)]/60">
                Estimated delivery
              </p>
              <p className="display-heading font-numeric break-words text-base leading-snug text-[var(--brand-plum)] sm:text-lg">
                {deliveryDate.format(new Date(estimated + "T00:00:00+05:30"))}
              </p>
            </div>
          </div>
        ) : (
          <p
            className={
              quote.delivery.status === "unserviceable"
                ? "rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                : "rounded-lg border border-dashed border-[var(--brand-gold)]/40 px-4 py-3 text-sm text-[var(--brand-ink)]/60"
            }
          >
            {quote.delivery.status === "unserviceable"
              ? "Delivery is unavailable for this PIN code and payment method."
              : quote.delivery.status === "unavailable"
                ? "Estimated delivery is temporarily unavailable."
                : "Enter your PIN code to check delivery."}
          </p>
        )}
      </div>
    </>
  );
}
