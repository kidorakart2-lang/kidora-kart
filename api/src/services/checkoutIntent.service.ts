import CheckoutIntent from "../models/checkoutIntent.js";
import CheckoutQuote from "../models/checkoutQuote.js";
import Order from "../models/order.js";
import { CHECKOUT_VERSION, COMMERCE_POLICY, paiseToRupees } from "../config/commercePolicy.js";
import { env } from "../config/env.js";
import { sanitizeShippingAddress } from "./checkoutAddress.js";
import { calculateCheckoutQuote, CheckoutQuoteError, type CreateCheckoutQuoteInput } from "./checkoutQuote.service.js";
import { reservePromotion } from "./promotion.service.js";
import { isDuplicateKey } from "./phoneAuth.service.js";
import { TransactionUnavailableError, withRequiredTransaction } from "../lib/transaction.js";

const validIntentId = (id: unknown): id is string => typeof id === "string" && /^[a-f\d-]{36}$/.test(id);
const termsChanged = () => new CheckoutQuoteError("QUOTE_CHANGED", "Review your updated order total and delivery details to continue.", 409);
const invalidIntent = () => new CheckoutQuoteError("INTENT_EXPIRED", "This checkout attempt has expired. Review your order to continue.", 409);
const textField = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";

export async function saveCheckoutIntent(body: Record<string, unknown>, browserKey: string, userId?: string) {
  if (!validIntentId(body.quoteId)) throw termsChanged();
  const { value: address, error } = sanitizeShippingAddress(body.shippingAddress);
  if (!address) throw new CheckoutQuoteError("ADDRESS_INCOMPLETE", error ?? "Enter your delivery address.");

  const quote = await CheckoutQuote.findOne({
    quoteId: body.quoteId, browserKey, checkoutVersion: CHECKOUT_VERSION, expiresAt: { $gt: new Date() },
    $or: [{ userId: null }, ...(userId ? [{ userId }] : [])],
  }).lean();
  if (!quote?.termsHash || !quote.pricing || !quote.requestedItems.length || quote.pincode !== address.pincode) throw termsChanged();
  if (quote.pricing.totalPaise < COMMERCE_POLICY.minGatewayAmountPaise) {
    throw new CheckoutQuoteError("MINIMUM_PAYABLE", "The total is below the minimum payable amount. Review your cart or promotion.");
  }
  const data = {
    _id: quote.quoteId, quoteId: quote.quoteId, userId: userId ?? null, browserKey,
    termsHash: quote.termsHash, quoteExpiresAt: quote.expiresAt,
    requestedItems: quote.requestedItems, purchaseType: quote.purchaseType,
    paymentMethod: quote.paymentMethod, promoCode: quote.promoCode, shippingAddress: address,
    giftWrap: quote.pricing.giftWrapPaise > 0,
    deductAccountCart: Boolean(quote.userId),
    isGift: body.isGift === true,
    giftMessage: body.isGift === true ? textField(body.giftMessage, 250) : "",
    personalizedName: textField(body.personalizedName, 100), notes: textField(body.notes, 500),
    expiresAt: new Date(Date.now() + COMMERCE_POLICY.intentTtlMs),
  };
  let intent;
  try {
    intent = await CheckoutIntent.findOneAndUpdate({ _id: quote.quoteId, browserKey },
      { $setOnInsert: data }, { upsert: true, new: true, runValidators: true }).lean();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    intent = await CheckoutIntent.findOne({ _id: quote.quoteId, browserKey }).lean();
  }
  if (!intent || (intent.userId && String(intent.userId) !== userId)) throw invalidIntent();
  const keys = ["giftWrap", "isGift", "giftMessage", "personalizedName", "notes"] as const;
  if (keys.some((key) => data[key] !== intent[key]) ||
      Object.entries(address).some(([key, value]) => intent.shippingAddress?.[key as keyof typeof address] !== value)) throw termsChanged();
  return { intentId: intent._id, expiresAt: intent.expiresAt };
}

export async function readCheckoutIntent(id: unknown, browserKey: string, userId?: string) {
  if (!validIntentId(id)) throw invalidIntent();
  const intent = await CheckoutIntent.findOne({
    _id: id, browserKey, expiresAt: { $gt: new Date() },
    $or: [{ userId: null }, ...(userId ? [{ userId }] : [])],
  }).lean();
  if (!intent) throw invalidIntent();
  return {
    quoteId: intent.quoteId, purchaseType: intent.purchaseType, paymentMethod: intent.paymentMethod,
    items: intent.requestedItems, shippingAddress: intent.shippingAddress, promoCode: intent.promoCode,
    isGift: intent.isGift, giftWrap: intent.giftWrap, giftMessage: intent.giftMessage,
    personalizedName: intent.personalizedName, notes: intent.notes,
  };
}

export async function submitCheckoutIntent(id: unknown, browserKey: string, userId: string) {
  if (!validIntentId(id)) throw invalidIntent();
  const existing = await Order.findOne({ checkoutIntentId: id, userId });
  if (existing) return existing;

  const intent = await CheckoutIntent.findOneAndUpdate({
    _id: id, browserKey, expiresAt: { $gt: new Date() },
    $or: [{ userId: null }, { userId }],
  }, { $set: { userId } }, { new: true }).lean();
  if (!intent || !intent.shippingAddress) throw invalidIntent();
  if (intent.quoteExpiresAt <= new Date()) throw termsChanged();

  const quote = await calculateCheckoutQuote({
    purchaseType: intent.purchaseType as CreateCheckoutQuoteInput["purchaseType"],
    items: intent.requestedItems as CreateCheckoutQuoteInput["items"],
    paymentMethod: intent.paymentMethod as CreateCheckoutQuoteInput["paymentMethod"],
    pincode: intent.shippingAddress.pincode, giftWrap: intent.giftWrap ?? false, promoCode: intent.promoCode ?? undefined,
  }, userId);
  if (quote.termsHash !== intent.termsHash) throw termsChanged();
  if (quote.delivery.status === "unserviceable") {
    throw new CheckoutQuoteError("DELIVERY_UNAVAILABLE", "Delivery is unavailable for this PIN code and payment method.");
  }
  if (quote.delivery.status !== "available" && !env.CHECKOUT_ALLOW_UNCHECKED_DELIVERY) {
    throw new CheckoutQuoteError("DELIVERY_UNAVAILABLE", "We couldn't check delivery right now. Please try again.", 503);
  }

  const { pricing, applied, split, delivery } = quote;
  const payload = {
    userId, checkoutIntentId: id, quoteId: intent.quoteId, idempotencyKey: id, idempotencyHash: quote.termsHash,
    purchaseType: quote.purchaseType,
    deductAccountCart: intent.deductAccountCart === true,
    items: quote.validated.map((item, index) => ({
      ...item,
      subtotalPaise: quote.items[index]!.lineSubtotalPaise,
      priceAtPurchasePaise: quote.items[index]!.unitPricePaise,
      discountAllocatedPaise: quote.items[index]!.lineDiscountPaise,
      personalizedName: item.isPersonalized ? intent.personalizedName : undefined,
      addedFrom: quote.purchaseType,
    })),
    pricing: {
      ...pricing, subtotal: paiseToRupees(pricing.subtotalPaise),
      advance: paiseToRupees(split.codAdvancePaise), discount: { amount: paiseToRupees(pricing.promoDiscountPaise) },
      shipping: paiseToRupees(pricing.deliveryFeePaise), total: paiseToRupees(pricing.totalPaise),
    },
    ...(applied ? { promotion: {
      promotionId: applied.promotionId, code: applied.code, revision: applied.revision,
      state: "reserved", reservedUntil: new Date(Date.now() + COMMERCE_POLICY.promoReservationMs),
    } } : {}),
    shippingAddress: intent.shippingAddress, billingAddress: intent.shippingAddress,
    isGift: intent.isGift, giftMessage: intent.giftMessage, giftWrap: intent.giftWrap,
    giftWrapCharges: paiseToRupees(pricing.giftWrapPaise), notes: { customer: intent.notes },
    shipping: {
      manual: true,
      ...(delivery.estimatedDate ? { estimatedDelivery: new Date(delivery.estimatedDate + "T00:00:00+05:30") } : {}),
    },
    payment: { status: "pending", method: split.method === "cod" ? "cod" : "razorpay",
      collectionMethod: split.method, codAdvance: split.method === "cod" },
  };

  try {
    if (!applied) return await Order.create(payload);
    return await withRequiredTransaction(async (session) => {
      const prior = await Order.findOne({ checkoutIntentId: id, userId }).session(session);
      if (prior) return prior;
      if (!await reservePromotion(applied, userId, session)) {
        throw new CheckoutQuoteError("PROMO_LIMIT_REACHED", "This promotion is no longer available. Review your order to continue.", 409);
      }
      const [order] = await Order.create([payload], { session });
      return order!;
    });
  } catch (error) {
    if (error instanceof TransactionUnavailableError) {
      throw new CheckoutQuoteError("CHECKOUT_UNAVAILABLE", "Checkout with this offer is temporarily unavailable. Please try again later.", 503);
    }
    if (isDuplicateKey(error)) {
      const replay = await Order.findOne({ checkoutIntentId: id, userId });
      if (replay) return replay;
    }
    throw error;
  }
}
