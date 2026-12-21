import { createHash, randomUUID } from "node:crypto";
import { Types } from "mongoose";
import Cart from "../models/cart.js";
import CheckoutQuote from "../models/checkoutQuote.js";
import { env } from "../config/env.js";
import {
  CHECKOUT_VERSION, COMMERCE_POLICY, deliveryFeeFor, paiseToRupees, paymentSplit, rupeesToPaise,
  type PaymentCollectionMethod,
} from "../config/commercePolicy.js";
import { CartValidationError, validateAndPriceCart, type CartItemInput } from "./cartValidation.service.js";
import { getCheckoutDelivery } from "./checkoutDelivery.service.js";
import { checkoutPromotions, promotionCode } from "./promotion.service.js";

export class CheckoutQuoteError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 422,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "CheckoutQuoteError";
  }
}

export interface CreateCheckoutQuoteInput {
  purchaseType?: "cart" | "direct";
  items?: CartItemInput[];
  paymentMethod?: PaymentCollectionMethod;
  giftWrap?: boolean;
  promoCode?: string;
  pincode?: string | null;
}

function normalizeInputItems(items: unknown): CartItemInput[] {
  if (!Array.isArray(items) || items.length === 0 || items.length > COMMERCE_POLICY.maxQuoteLines) {
    throw new CheckoutQuoteError("CART_EMPTY", "Check your cart before requesting a quote.", 400);
  }
  return items.map((line) => {
    if (!line || typeof line.productId !== "string" || !Types.ObjectId.isValid(line.productId) ||
        typeof line.colorId !== "string" || !Types.ObjectId.isValid(line.colorId) ||
        (line.variantId && (typeof line.variantId !== "string" || !Types.ObjectId.isValid(line.variantId)))) {
      throw new CheckoutQuoteError("PRODUCT_UNAVAILABLE", "Check the selected product and colour.");
    }
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      throw new CheckoutQuoteError("PRODUCT_LIMIT_EXCEEDED", "Select a valid quantity.");
    }
    return {
      productId: line.productId.toLowerCase(), colorId: line.colorId.toLowerCase(), quantity: line.quantity,
      ...(line.variantId ? { variantId: line.variantId.toLowerCase() } : {}),
    };
  });
}

async function resolveInputItems(input: CreateCheckoutQuoteInput, userId?: string) {
  if (input.items === undefined && input.purchaseType === "cart" && userId) {
    const cart = await Cart.findOne({ user: userId }).lean();
    return normalizeInputItems(cart?.items.map((item) => ({
      productId: String(item.product), colorId: String(item.color), quantity: item.quantity,
    })));
  }
  return normalizeInputItems(input.items);
}

export async function calculateCheckoutQuote(input: CreateCheckoutQuoteInput, userId?: string) {
  const purchaseType = input.purchaseType === "cart" ? "cart" as const : "direct" as const;
  const requestedItems = await resolveInputItems(input, userId);
  const pincode = typeof input.pincode === "string" ? input.pincode.trim() || null : null;
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) {
    throw new CheckoutQuoteError("ADDRESS_INCOMPLETE", "Enter a valid six-digit PIN code.");
  }
  const code = promotionCode(input.promoCode);
  if (code && !/^[A-Z0-9_-]{3,32}$/.test(code)) {
    throw new CheckoutQuoteError("PROMO_NOT_ELIGIBLE", "Enter a valid promo code.");
  }
  const validated = await validateAndPriceCart(requestedItems).catch((error: unknown) => {
    if (!(error instanceof CartValidationError)) throw error;
    const first = error.items[0];
    throw new CheckoutQuoteError(first?.type === "product_limit" ? "PRODUCT_LIMIT_EXCEEDED" : "PRODUCT_UNAVAILABLE",
      first?.message ?? error.message, 422, { items: error.items });
  });
  const { applied, offers } = await checkoutPromotions(validated, code, userId);
  if (code && !applied) {
    throw new CheckoutQuoteError("PROMO_NOT_ELIGIBLE", "This code is unavailable for this checkout. Review or remove it.");
  }
  const giftWrapPaise = input.giftWrap === true ? rupeesToPaise(env.DEFAULT_GIFT_WRAP_FEE) : 0;
  const items = validated.map((item, index) => {
    const lineSubtotalPaise = rupeesToPaise(item.subtotal);
    const lineDiscountPaise = applied?.allocation[index] ?? 0;
    return {
      productId: item.productId, colorId: item.colorId, variantId: item.variantId,
      name: item.name, thumbnailUrl: item.image || item.images[0] || "", quantity: item.quantity,
      unitPricePaise: rupeesToPaise(item.priceAtPurchase), lineSubtotalPaise, lineDiscountPaise,
      lineTotalPaise: lineSubtotalPaise - lineDiscountPaise, sku: item.sku,
      variantName: item.variantName ?? null,
    };
  });
  const subtotalPaise = items.reduce((sum, item) => sum + item.lineSubtotalPaise, 0);
  const promoDiscountPaise = applied?.discountPaise ?? 0;
  // The threshold is judged on what the customer actually pays for the goods,
  // so a promo that drops the cart below it also attracts the delivery fee.
  const deliveryFeePaise = deliveryFeeFor(subtotalPaise - promoDiscountPaise);
  const totalPaise = subtotalPaise - promoDiscountPaise + giftWrapPaise + deliveryFeePaise;
  const codAvailable = totalPaise > COMMERCE_POLICY.codAdvancePaise;
  const method = input.paymentMethod === "cod" && codAvailable ? "cod" as const : "online" as const;
  const split = paymentSplit(totalPaise, method);
  const delivery = await getCheckoutDelivery(pincode, validated, method);
  const pricing = {
    currency: COMMERCE_POLICY.currency, version: COMMERCE_POLICY.version, subtotalPaise,
    promoDiscountPaise, giftWrapPaise, deliveryFeePaise, totalPaise,
    dueNowPaise: split.dueNowPaise, dueOnDeliveryPaise: split.dueOnDeliveryPaise,
  };
  const termsHash = createHash("sha256").update(JSON.stringify([
    CHECKOUT_VERSION, purchaseType, items.map(({ productId, colorId, variantId, quantity, unitPricePaise, lineSubtotalPaise, lineDiscountPaise }) =>
      [productId, colorId, variantId, quantity, unitPricePaise, lineSubtotalPaise, lineDiscountPaise]),
    pricing, method, pincode, delivery.status, delivery.estimatedDate, applied?.promotionId, applied?.revision,
  ])).digest("hex");
  return { purchaseType, requestedItems, pincode, items, validated, applied, offers, termsHash, pricing, split, codAvailable, delivery };
}

export async function createCheckoutQuote(input: CreateCheckoutQuoteInput, userId?: string, browserKey?: string) {
  const quote = await calculateCheckoutQuote(input, userId);
  const { pricing, delivery, split, codAvailable } = quote;
  const quoteId = randomUUID();
  const expiresAt = new Date(Date.now() + COMMERCE_POLICY.quoteTtlMs);
  await CheckoutQuote.create({
    quoteId, userId: userId ?? null, browserKey, purchaseType: quote.purchaseType,
    requestedItems: quote.requestedItems, termsHash: quote.termsHash,
    items: quote.items, pricing, paymentMethod: split.method, pincode: quote.pincode,
    promoCode: quote.applied?.code, policyVersion: COMMERCE_POLICY.version,
    checkoutVersion: CHECKOUT_VERSION, expiresAt,
  });
  const display = {
    subtotal: paiseToRupees(pricing.subtotalPaise),
    promoDiscount: paiseToRupees(pricing.promoDiscountPaise),
    giftWrap: paiseToRupees(pricing.giftWrapPaise),
    deliveryFee: paiseToRupees(pricing.deliveryFeePaise),
    total: paiseToRupees(pricing.totalPaise),
    dueNow: paiseToRupees(pricing.dueNowPaise),
    dueOnDelivery: paiseToRupees(pricing.dueOnDeliveryPaise),
  };
  const offer = ({ code, discountPaise, expiresAt, title, kind, autoApplied }: NonNullable<typeof quote.applied>) =>
    ({ code, title, kind, autoApplied, discountPaise, expiresAt, discount: paiseToRupees(discountPaise) });
  return {
    ...checkoutConfig(), quoteId, expiresAt, purchaseType: quote.purchaseType,
    items: quote.items.map((item) => ({
      ...item, unitPrice: paiseToRupees(item.unitPricePaise),
      lineSubtotal: paiseToRupees(item.lineSubtotalPaise), lineDiscount: paiseToRupees(item.lineDiscountPaise),
      lineTotal: paiseToRupees(item.lineTotalPaise),
    })),
    pricing: { ...pricing, display },
    payment: {
      ...split, codAvailable, minimumMet: pricing.totalPaise >= COMMERCE_POLICY.minGatewayAmountPaise,
      minimum: paiseToRupees(COMMERCE_POLICY.minGatewayAmountPaise),
      display: { dueNow: display.dueNow, dueOnDelivery: display.dueOnDelivery },
    },
    delivery: { status: delivery.status, estimatedDate: delivery.estimatedDate, pincode: quote.pincode },
    promotion: quote.applied ? offer(quote.applied) : null,
    offers: quote.offers.map(offer),
  };
}

export function checkoutConfig() {
  return {
    checkoutVersion: CHECKOUT_VERSION, policyVersion: COMMERCE_POLICY.version, currency: COMMERCE_POLICY.currency,
    maxUnitsPerProduct: COMMERCE_POLICY.maxUnitsPerProduct, deliveryFeePaise: COMMERCE_POLICY.deliveryFeePaise,
    freeDeliveryThresholdPaise: COMMERCE_POLICY.freeDeliveryThresholdPaise,
    codAdvancePaise: COMMERCE_POLICY.codAdvancePaise, quoteTtlMs: COMMERCE_POLICY.quoteTtlMs,
    paymentMethods: ["online", "cod"] as const, allowUncheckedDelivery: env.CHECKOUT_ALLOW_UNCHECKED_DELIVERY,
    display: {
      deliveryFee: paiseToRupees(COMMERCE_POLICY.deliveryFeePaise),
      freeDeliveryThreshold: paiseToRupees(COMMERCE_POLICY.freeDeliveryThresholdPaise),
      codAdvance: paiseToRupees(COMMERCE_POLICY.codAdvancePaise),
      giftWrapFee: env.DEFAULT_GIFT_WRAP_FEE,
    },
  };
}
