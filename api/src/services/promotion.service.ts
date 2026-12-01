import type { ClientSession, Types } from "mongoose";
import Promotion, { type IPromotion } from "../models/promotion.js";
import Order from "../models/order.js";
import type { ValidatedItem } from "./cartValidation.service.js";
import { rupeesToPaise } from "../config/commercePolicy.js";

type Rule = IPromotion & { _id: Types.ObjectId };

export interface AppliedPromotion {
  promotionId: string;
  code: string;
  revision: number;
  discountPaise: number;
  allocation: number[];
  expiresAt: Date | null;
}

export function promotionCode(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export function calculatePromotion(rule: Rule, items: ValidatedItem[], userId?: string, at = new Date()): AppliedPromotion | null {
  if (rule.status !== "active" || (rule.startsAt && rule.startsAt > at) || (rule.endsAt && rule.endsAt <= at)) return null;
  if (rule.customerIds.length && !rule.customerIds.some((id) => String(id) === userId)) return null;
  const products = new Set(rule.productIds.map(String));
  const variants = new Set(rule.variantIds.map(String));
  const categories = new Set(rule.categoryIds.map(String));
  const scoped = Boolean(products.size || variants.size || categories.size);
  const bases = items.map((item) => !scoped || products.has(item.productId) ||
    (item.variantId && variants.has(item.variantId)) || item.categoryIds.some((id) => categories.has(id))
    ? rupeesToPaise(item.subtotal) : 0);
  const subtotal = bases.reduce((sum, base) => sum + base, 0);
  if (!subtotal || subtotal < (rule.minimumSubtotalPaise ?? 0)) return null;
  const beforeCap = rule.kind === "fixed" ? rule.value : Math.round(subtotal * rule.value / 100);
  const discountPaise = Math.min(subtotal, beforeCap, rule.maximumDiscountPaise ?? subtotal);
  if (discountPaise <= 0) return null;
  let remaining = discountPaise;
  let baseRemaining = subtotal;
  const allocation = bases.map((base) => {
    if (!base) return 0;
    const slice = Math.floor(remaining * base / baseRemaining);
    remaining -= slice;
    baseRemaining -= base;
    return slice;
  });
  return { promotionId: String(rule._id), code: rule.code, revision: rule.revision ?? 1,
    discountPaise, allocation, expiresAt: rule.endsAt ?? null };
}

export async function promotionHasCapacity(rule: Rule, userId?: string, session?: ClientSession, now = new Date()) {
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
  }).sort({ code: 1 }).limit(50).lean();
  const selected = code ? rules.find((rule) => rule.code === code)
    ?? await Promotion.findOne({ code }).lean() : undefined;
  const checks = await Promise.all(rules.filter((rule) => rule.discoverable).map(async (rule) => {
    const offer = calculatePromotion(rule, items, userId, at);
    return offer && await promotionHasCapacity(rule, userId) ? offer : null;
  }));
  const applied = selected ? calculatePromotion(selected, items, userId, at) : null;
  return {
    offers: checks.filter((offer) => offer !== null).slice(0, 10),
    applied: applied && selected && await promotionHasCapacity(selected, userId) ? applied : null,
  };
}

export async function reservePromotion(applied: AppliedPromotion, userId: string, session: ClientSession) {
  // A write to the shared campaign serializes last-use checks across shoppers.
  const now = new Date();
  const rule = await Promotion.findOneAndUpdate({
    _id: applied.promotionId, revision: applied.revision, status: "active",
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
    ],
  }, { $inc: { reservationSerial: 1 } }, { session, new: true }).lean();
  return Boolean(rule && await promotionHasCapacity(rule, userId, session, now));
}
