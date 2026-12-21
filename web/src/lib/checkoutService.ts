import type { CheckoutFormData } from "@/types";

const API_URL = "/api/website";

export type CheckoutPaymentMethod = "online" | "cod";

export interface CheckoutQuoteLine {
  productId: string;
  colorId: string;
  quantity: number;
  variantId?: string;
}

export interface CheckoutQuoteRequest {
  purchaseType?: "cart" | "direct";
  items?: CheckoutQuoteLine[];
  paymentMethod?: CheckoutPaymentMethod;
  giftWrap?: boolean;
  promoCode?: string;
  pincode?: string;
}

export interface CheckoutQuoteItem extends CheckoutQuoteLine {
  name: string;
  thumbnailUrl: string;
  unitPricePaise: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTotalPaise: number;
  unitPrice: number;
  lineSubtotal: number;
  lineDiscount: number;
  lineTotal: number;
  sku?: string | null;
  variantName?: string | null;
}

export interface CheckoutQuote {
  quoteId: string;
  checkoutVersion: string;
  policyVersion: string;
  currency: "INR";
  purchaseType: "cart" | "direct";
  allowUncheckedDelivery: boolean;
  display: CheckoutConfig["display"];
  expiresAt: string;
  items: CheckoutQuoteItem[];
  pricing: {
    currency: "INR";
    version: string;
    subtotalPaise: number;
    promoDiscountPaise: number;
    giftWrapPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    dueNowPaise: number;
    dueOnDeliveryPaise: number;
    display: {
      subtotal: number;
      promoDiscount: number;
      giftWrap: number;
      deliveryFee: number;
      total: number;
      dueNow: number;
      dueOnDelivery: number;
    };
  };
  payment: {
    method: CheckoutPaymentMethod;
    codAdvancePaise: number;
    codAvailable: boolean;
    minimumMet: boolean;
    minimum: number;
    dueNowPaise: number;
    dueOnDeliveryPaise: number;
    display: { dueNow: number; dueOnDelivery: number };
  };
  delivery: {
    status: "not_checked" | "available" | "unavailable" | "unserviceable";
    pincode: string | null;
    estimatedDate: string | null;
  };
  promotion: CheckoutOffer | null;
  offers: CheckoutOffer[];
}

interface CheckoutOffer {
  code: string;
  title?: string;
  kind?: string;
  autoApplied?: boolean;
  discount: number;
  discountPaise: number;
  expiresAt: string | null;
}

export interface CheckoutConfig {
  checkoutVersion: string;
  policyVersion: string;
  currency: "INR";
  maxUnitsPerProduct: number;
  deliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  codAdvancePaise: number;
  quoteTtlMs: number;
  paymentMethods: CheckoutPaymentMethod[];
  display: { deliveryFee: number; freeDeliveryThreshold: number; codAdvance: number; giftWrapFee: number };
}

async function checkoutFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}/checkout${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.success === false) {
    throw {
      status: response.status,
      code: body?.code as string | undefined,
      message: body?.message as string | undefined,
      details: body?.details,
    };
  }
  return body as T;
}

export async function getCheckoutConfig(): Promise<CheckoutConfig> {
  const body = await checkoutFetch<{ config: CheckoutConfig }>("/config");
  return body.config;
}

export async function createCheckoutQuote(
  input: CheckoutQuoteRequest,
  signal?: AbortSignal,
): Promise<CheckoutQuote> {
  const body = await checkoutFetch<{ quote: CheckoutQuote }>("/quote", {
    method: "POST",
    body: JSON.stringify(input),
    signal,
  });
  return body.quote;
}

export interface CheckoutIntent {
  quoteId: string;
  purchaseType: "cart" | "direct";
  paymentMethod: CheckoutPaymentMethod;
  items: CheckoutQuoteLine[];
  promoCode?: string;
  giftWrap?: boolean;
  isGift?: boolean;
  giftMessage?: string;
  personalizedName?: string;
  notes?: string;
  shippingAddress: CheckoutFormData["shippingAddress"];
}

export interface CheckoutPayment {
  orderId: string;
  status: string;
  payment: { amountPaise: number; razorpayOrderId: string; currency: string; keyId: string; alreadyPaid: boolean };
}

export function saveCheckoutIntent(quoteId: string, draft: CheckoutFormData) {
  return checkoutFetch<{ intentId: string }>("/intent", {
    method: "POST", body: JSON.stringify({ ...draft, personalizedName: draft.isPersonalizedName, quoteId }),
  });
}

export async function readCheckoutIntent(intentId: string, signal?: AbortSignal) {
  const { intent } = await checkoutFetch<{ intent: CheckoutIntent }>(`/intent/${encodeURIComponent(intentId)}`, { signal });
  return intent;
}

export function submitCheckoutIntent(intentId: string) {
  return checkoutFetch<CheckoutPayment>("/submit", { method: "POST", body: JSON.stringify({ intentId }) });
}
