import { Router } from "express";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import protect, { adminOnly, csrfProtection } from "../../middleware/authMiddleware.js";
import Promotion from "../../models/promotion.js";
import Order from "../../models/order.js";
import Product from "../../models/product.js";
import User from "../../models/user.js";
import AuditLog from "../../models/auditLog.js";
import { isDuplicateKey } from "../../services/phoneAuth.service.js";
import { success, fail } from "../../utils/responses.js";
import { withOptionalTransaction } from "../../lib/transaction.js";

const router = Router();
router.use(protect, adminOnly, csrfProtection);
const ids = z.array(z.string().regex(/^[\da-f]{24}$/i)).max(100).default([])
  .transform((values) => Array.from(new Set(values.map((id) => id.toLowerCase()))));
const count = z.number().int().positive().max(1_000_000).nullable().default(null);
const date = z.string().datetime({ offset: true }).nullable().default(null);
const input = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/).optional(),
  title: z.string().trim().max(80).default(""),
  kind: z.enum(["fixed", "percentage", "first_order", "buy_x_get_y", "bundle"]),
  value: z.number().min(0).max(10_000_000).default(0),
  buyQuantity: z.number().int().min(1).max(100).nullable().default(null),
  freeQuantity: z.number().int().min(1).max(100).nullable().default(null),
  bundlePricePaise: z.number().int().min(1).max(10_000_000).nullable().default(null),
  maximumDiscountPaise: count,
  minimumSubtotalPaise: z.number().int().min(0).max(10_000_000).default(0),
  status: z.enum(["draft", "active", "paused", "archived"]),
  startsAt: date, endsAt: date,
  customerIds: ids, productIds: ids, categoryIds: ids, variantIds: ids,
  maxUses: count, maxUsesPerCustomer: count, discoverable: z.boolean().default(true),
})
  .refine((value) => {
    if (value.kind === "fixed") return Number.isInteger(value.value) && value.value >= 1;
    if (value.kind === "percentage" || value.kind === "first_order") return value.value >= 1 && value.value <= 100;
    if (value.kind === "buy_x_get_y") return Boolean(value.buyQuantity && value.freeQuantity);
    return Boolean(value.buyQuantity && value.bundlePricePaise);
  }, "Check the offer amount and quantities")
  .refine((value) => value.kind !== "fixed" && value.kind !== "percentage" || Boolean(value.code),
    "Add a code for a typed promo code")
  .refine((value) => !value.startsAt || !value.endsAt || Date.parse(value.startsAt) < Date.parse(value.endsAt), "End date must follow the start date");

router.get("/", async (_req, res) => {
  const promotions = await Promotion.find().sort({ createdAt: -1 }).limit(200).lean();
  const counts = await Order.aggregate<{ _id: Types.ObjectId; redeemed: number; reserved: number }>([
    { $match: { "promotion.promotionId": { $in: promotions.map((promotion) => promotion._id) }, $or: [
      { "promotion.state": "redeemed" }, { "promotion.state": "reserved", "promotion.reservedUntil": { $gt: new Date() } },
    ] } },
    { $group: { _id: "$promotion.promotionId",
      redeemed: { $sum: { $cond: [{ $eq: ["$promotion.state", "redeemed"] }, 1, 0] } },
      reserved: { $sum: { $cond: [{ $eq: ["$promotion.state", "reserved"] }, 1, 0] } },
    } },
  ]);
  const countsById = new Map(counts.map((row) => [String(row._id), row]));
  return success(res, promotions.map((promotion) => {
    const { redeemed = 0, reserved = 0 } = countsById.get(String(promotion._id)) ?? {};
    return { ...promotion, redeemed, reserved, remaining: promotion.maxUses ? Math.max(0, promotion.maxUses - redeemed - reserved) : null };
  }));
});

router.get("/scope", async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  if (query.length < 2) return success(res, []);
  const text = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  if (req.query.kind === "customer") {
    const users = await User.find({ role: "user", deletedAt: null, $or: [
      { name: text }, { email: text }, { verifiedPhone: text },
    ] }).limit(12).select("name email verifiedPhone").lean();
    return success(res, users.map((user) => ({
      id: String(user._id), label: user.name,
      detail: user.email ?? (user.verifiedPhone ? `Phone ending ${user.verifiedPhone.slice(-4)}` : undefined),
    })));
  }
  const products = await Product.find({ deletedAt: null, $or: [{ name: text }, { code: text }] })
    .limit(12).select("name code variants").lean();
  return success(res, products.map((product) => ({ id: String(product._id), label: product.name, detail: product.code,
    variants: product.variants.map((variant) => ({ id: String(variant._id), label: `${product.name} · ${variant.name}` })) })));
});

router.put("/:id", async (req, res) => {
  const id = String(req.params.id);
  if (id !== "new" && !Types.ObjectId.isValid(id)) return fail(res, "Invalid promotion", 400);
  const result = input.safeParse(req.body);
  if (!result.success) return fail(res, result.error.issues[0]?.message ?? "Check the promotion settings", 422);
  const admin = req.user;
  if (!admin?._id || !admin.email) return fail(res, "Admin session required", 401);
  try {
    const saved = await withOptionalTransaction(async (session) => {
      const before = id === "new" ? null : await Promotion.findById(id).session(session ?? null).lean();
      if (id !== "new" && !before) return null;
      const automatic = ["first_order", "buy_x_get_y", "bundle"].includes(result.data.kind);
      const code = automatic
        ? (result.data.code || before?.code || `AUTO-${new mongoose.Types.ObjectId().toHexString().slice(-8).toUpperCase()}`)
        : result.data.code!;
      const update = { ...result.data, code, updatedBy: admin._id, discoverable: automatic ? true : result.data.discoverable };
      const promotion = before
        ? await Promotion.findByIdAndUpdate(id, { $set: update, $inc: { revision: 1 } }, { session: session ?? null, new: true, runValidators: true })
        : (await Promotion.create([update], session ? { session } : {}))[0];
      if (!promotion) return null;
      await AuditLog.create([{
        action: "promotion_edit", adminId: admin._id, adminEmail: admin.email,
        details: { promotionId: promotion._id, code: promotion.code, previousRevision: before?.revision, revision: promotion.revision,
          fromStatus: before?.status, status: promotion.status }, ip: req.ip,
      }], session ? { session } : {});
      return promotion;
    });
    return saved ? success(res, saved, "Promotion saved") : fail(res, "Promotion not found", 404);
  } catch (error) {
    if (isDuplicateKey(error)) return fail(res, "This promo code already exists", 409);
    throw error;
  }
});

export default router;
