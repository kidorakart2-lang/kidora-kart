import mongoose, { Schema, type InferSchemaType } from "mongoose";

/**
 * Kinds of campaign:
 * - fixed / percentage: a typed promo code (or an automatic code when discoverable).
 * - first_order: percentage off, only for a shopper with no earlier order. No code needed.
 * - buy_x_get_y: buy X units, get Y units free, limited to the chosen categories.
 * - bundle: N units of the chosen categories for one fixed price.
 * Automatic kinds get a hidden code (`AUTO-...`) so the unique code index still holds.
 */
export const PROMOTION_KINDS = ["fixed", "percentage", "first_order", "buy_x_get_y", "bundle"] as const;
export type PromotionKind = (typeof PROMOTION_KINDS)[number];
export const AUTOMATIC_KINDS: PromotionKind[] = ["first_order", "buy_x_get_y", "bundle"];
export function isAutomaticKind(kind: unknown): boolean {
  return AUTOMATIC_KINDS.includes(kind as PromotionKind);
}

const schema = new Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  title: { type: String, default: "", trim: true },
  kind: { type: String, enum: PROMOTION_KINDS, required: true },
  /** Percent for percentage and first_order; paise for fixed and bundle. */
  value: { type: Number, required: true, min: 0 },
  buyQuantity: { type: Number, min: 1, default: null },
  freeQuantity: { type: Number, min: 1, default: null },
  bundlePricePaise: { type: Number, min: 1, default: null },
  maximumDiscountPaise: Number,
  minimumSubtotalPaise: { type: Number, default: 0 },
  status: { type: String, enum: ["draft", "active", "paused", "archived"], default: "draft" },
  startsAt: Date,
  endsAt: Date,
  customerIds: { type: [Schema.Types.ObjectId], default: [] },
  productIds: { type: [Schema.Types.ObjectId], default: [] },
  variantIds: { type: [Schema.Types.ObjectId], default: [] },
  categoryIds: { type: [Schema.Types.ObjectId], default: [] },
  maxUses: Number,
  maxUsesPerCustomer: Number,
  discoverable: { type: Boolean, default: true },
  revision: { type: Number, default: 1 },
  reservationSerial: { type: Number, default: 0 },
  updatedBy: { type: Schema.Types.ObjectId, ref: "users" },
}, { timestamps: true });

schema.index({ status: 1, discoverable: 1, startsAt: 1, endsAt: 1 });
export type IPromotion = InferSchemaType<typeof schema>;
export default mongoose.model("Promotion", schema);
