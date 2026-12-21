import type { ClientSession, Types } from "mongoose";
import Promotion, { isAutomaticKind, type IPromotion } from "../models/promotion.js";
import Order from "../models/order.js";
import type { ValidatedItem } from "./cartValidation.service.js";
import { deliveryFeeFor, paiseToRupees, rupeesToPaise } from "../config/commercePolicy.js";

type Rule = IPromotion & { _id: Types.ObjectId };

export interface AppliedPromotion {
  promotionId: string;
  code: string;
  title: string;
  kind: string;
  autoApplied: boolean;
  revision: number;
  discountPaise: number;
  allocation: number[];
  expiresAt: Date | null;
}

export interface PromotionContext {
  /** False when the signed-in shopper already has an earlier order. Guests stay true. */
  firstOrderEligible: boolean;
}

/** Orders that count as an earlier purchase for the first-order offer. */
const PRIOR_ORDER_STATUSES = { $nin: ["payment_failed", "cancelled"] };

export function promotionCode(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export async function hasPriorOrder(userId?: string, session?: ClientSession) {
  if (!userId) return false;
  const found = await Order.exists({ userId, status: PRIOR_ORDER_STATUSES }).session(session ?? null);
  return Boolean(found);
}

/** Short text the storefront and admin can show for an offer. */
export function offerLabel(rule: Pick<IPromotion, "kind" | "value" | "buyQuantity" | "freeQuantity" | "bundlePricePaise" | "title">) {
  if (rule.title?.trim()) return rule.title.trim();
  switch (rule.kind) {
    case "first_order":
      return `First order: ${rule.value}% off`;
    case "buy_x_get_y":
      return `Buy ${rule.buyQuantity}, get ${rule.freeQuantity} free`;
    case "bundle":
      return `Any ${rule.buyQuantity} for ₹${paiseToRupees(rule.bundlePricePaise ?? 0)}`;
    case "percentage":
      return `${rule.value}% off`;
    default:
      return `₹${paiseToRupees(rule.value)} off`;
  }
}

/** Split a line total across its units, in paise, without losing a paise. */
function lineUnits(linePaise: number, quantity: number) {
  const base = Math.floor(linePaise / quantity);
  const extra = linePaise - base * quantity;
  return Array.from({ length: quantity }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Discount math for every campaign kind. Pure: the async checks (order
 * history, use limits) live in `checkoutPromotions` and `promotionHasCapacity`.
 */
export function calculatePromotion(
  rule: Rule,
  items: ValidatedItem[],
  userId?: string,
  at = new Date(),
  context: PromotionContext = { firstOrderEligible: true },
): AppliedPromotion | null {
  if (rule.status !== "active" || (rule.startsAt && rule.startsAt > at) || (rule.endsAt && rule.endsAt <= at)) return null;
  if (rule.kind === "first_order") {
    if (!context.firstOrderEligible) return null;
    if (rule.customerIds.length && !rule.customerIds.some((id) => String(id) === userId)) return null;
  } else if (rule.customerIds.length && !rule.customerIds.some((id) => String(id) === userId)) return null;

  const products = new Set(rule.productIds.map(String));
  const variants = new Set(rule.variantIds.map(String));
  const categories = new Set(rule.categoryIds.map(String));
  const scoped = Boolean(products.size || variants.size || categories.size);
  const linePaise = items.map((item) => rupeesToPaise(item.subtotal));
  const matches = items.map((item) => !scoped || products.has(item.productId) ||
    Boolean(item.variantId && variants.has(item.variantId)) || item.categoryIds.some((id) => categories.has(id)));
  const bases = linePaise.map((paise, index) => (matches[index] ? paise : 0));
  const subtotal = bases.reduce((sum, base) => sum + base, 0);
  if (!subtotal || subtotal < (rule.minimumSubtotalPaise ?? 0)) return null;

  const allocation = new Array<number>(items.length).fill(0);
  let discountPaise = 0;

  if (rule.kind === "buy_x_get_y" || rule.kind === "bundle") {
    const total = rule.buyQuantity ?? 0;
    if (total < 1) return null;
    const free = rule.kind === "buy_x_get_y" ? rule.freeQuantity ?? 0 : 0;
    if (rule.kind === "buy_x_get_y" && free < 1) return null;
    if (rule.kind === "bundle" && !(rule.bundlePricePaise && rule.bundlePricePaise > 0)) return null;

    // Every matching unit with its line index, most expensive first.
    const units: { index: number; price: number }[] = [];
    items.forEach((item, index) => {
      if (!matches[index]) return;
      const prices = lineUnits(linePaise[index]!, item.quantity);
      prices.forEach((price) => units.push({ index, price }));
    });
    units.sort((a, b) => b.price - a.price);

    if (rule.kind === "buy_x_get_y") {
      const groupSize = total + free;
      const groups = Math.floor(units.length / groupSize);
      for (let g = 0; g < groups; g++) {
        // Cheapest `free` units inside each paid group are free.
        for (let k = groupSize - 1; k >= total; k--) {
          const unit = units[g * groupSize + k]!;
          allocation[unit.index]! += unit.price;
          discountPaise += unit.price;
        }
      }
    } else {
      const bundlePrice = rule.bundlePricePaise!;
      const groups = Math.floor(units.length / total);
      for (let g = 0; g < groups; g++) {
        const group = units.slice(g * total, (g + 1) * total);
        const groupSum = group.reduce((sum, unit) => sum + unit.price, 0);
        let saving = Math.max(0, groupSum - bundlePrice);
        if (saving <= 0) continue;
        // Spread the saving over the group's units, in order.
        for (const unit of group) {
          if (saving <= 0) break;
          const take = Math.min(saving, unit.price);
          allocation[unit.index]! += take;
          saving -= take;
          discountPaise += take;
        }
      }
    }
  } else {
    // fixed, percentage and first_order: a share of the matching subtotal.
    const beforeCap = rule.kind === "fixed" ? rule.value : Math.round(subtotal * rule.value / 100);
    discountPaise = Math.min(subtotal, beforeCap, rule.maximumDiscountPaise ?? subtotal);
    let remaining = discountPaise;
    let baseRemaining = subtotal;
    bases.forEach((base, index) => {
      if (!base) return;
      const slice = index === bases.length - 1 ? remaining : Math.floor(remaining * base / baseRemaining);
      allocation[index] = Math.min(base, slice);
      remaining -= slice;
      baseRemaining -= base;
    });
  }

  // Never give back more than a line is worth.
  let over = 0;
  allocation.forEach((value, index) => {
    if (value > linePaise[index]!) {
      over += value - linePaise[index]!;
      allocation[index] = linePaise[index]!;
    }
  });
  discountPaise -= over;
  if (rule.maximumDiscountPaise && discountPaise > rule.maximumDiscountPaise) {
    let excess = discountPaise - rule.maximumDiscountPaise;
    for (let i = 0; i < allocation.length && excess > 0; i++) {
      const cut = Math.min(allocation[i]!, excess);
      allocation[i]! -= cut;
      excess -= cut;
    }
    discountPaise = rule.maximumDiscountPaise;
  }
  if (discountPaise <= 0) return null;

  return {
    promotionId: String(rule._id), code: rule.code, title: offerLabel(rule), kind: rule.kind,
    autoApplied: isAutomaticKind(rule.kind), revision: rule.revision ?? 1,
    discountPaise, allocation, expiresAt: rule.endsAt ?? null,
  };
}

export async function promotionHasCapacity(
  rule: Rule,
  userId?: string,
  session?: ClientSession,
  now = new Date(),
  context?: PromotionContext,
) {
  if (rule.kind === "first_order") {
    const eligible = context ? context.firstOrderEligible : !(await hasPriorOrder(userId, session));
    if (!eligible) return false;
  }
  const filter = {
    "promotion.promotionId": rule._id,
    $or: [
      { "promotion.state": "redeemed" },
      { "promotion.state": "reserved", "promotion.reservedUntil": { $gt: now } },
    ],
  };
  // Operations within a transaction use the same driver session and run in order.
  if (rule.maxUses && await Order.countDocuments(filter).session(session ?? null) >= rule.maxUses) return false;
  return !rule.maxUsesPerCustomer || !userId ||
    await Order.countDocuments({ ...filter, userId }).session(session ?? null) < rule.maxUsesPerCustomer;
}

export async function checkoutPromotions(items: ValidatedItem[], code: string, userId?: string) {
  const at = new Date();
  const rules = await Promotion.find({
    status: "active",
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: at } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gt: at } }] },
      { $or: [{ customerIds: { $size: 0 } }, ...(userId ? [{ customerIds: userId }] : [])] },
    ],
    $or: [{ discoverable: true }, ...(code ? [{ code }] : [])],
  }).sort({ code: 1 }).limit(100).lean() as Rule[];

  const context: PromotionContext = { firstOrderEligible: !(await hasPriorOrder(userId)) };

  // A supplied code may also be the hidden code stored in an earlier quote.
  // Code prefixes do not determine a campaign's kind or eligibility.
  const typedCode = code;
  let selected: Rule | undefined;
  if (typedCode) {
    selected = rules.find((rule) => rule.code === typedCode)
      ?? (await Promotion.findOne({ code: typedCode }).lean() as Rule | null)
      ?? undefined;
  }

  const subtotalPaise = items.reduce((sum, item) => sum + rupeesToPaise(item.subtotal), 0);
  const payable = (discountPaise: number) => subtotalPaise - discountPaise + deliveryFeeFor(subtotalPaise - discountPaise);
  const baselinePayable = payable(0);
  const offers: AppliedPromotion[] = [];
  for (const rule of rules) {
    if (!rule.discoverable) continue;
    const offer = calculatePromotion(rule, items, userId, at, context);
    if (offer && payable(offer.discountPaise) < baselinePayable &&
        await promotionHasCapacity(rule, userId, undefined, at, context)) offers.push(offer);
  }
  offers.sort((a, b) => payable(a.discountPaise) - payable(b.discountPaise) || b.discountPaise - a.discountPaise);

  let applied: AppliedPromotion | null = null;
  if (typedCode) {
    const offer = selected ? calculatePromotion(selected, items, userId, at, context) : null;
    applied = offer && payable(offer.discountPaise) < baselinePayable &&
      await promotionHasCapacity(selected!, userId, undefined, at, context) ? offer : null;
  } else {
    // Crossing the free-shipping threshold can make a small discount cost
    // more than the undiscounted order. Never auto-apply that offer.
    applied = offers[0] ?? null;
  }
  return { offers: offers.slice(0, 10), applied };
}

export async function reservePromotion(applied: AppliedPromotion, userId: string, session?: ClientSession) {
  // A write to the shared campaign serializes last-use checks across shoppers.
  const now = new Date();
  const rule = await Promotion.findOneAndUpdate({
    _id: applied.promotionId, revision: applied.revision, status: "active",
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
    ],
  }, { $inc: { reservationSerial: 1 } }, { session: session ?? null, new: true }).lean() as Rule | null;
  return Boolean(rule && await promotionHasCapacity(rule, userId, session, now));
}
