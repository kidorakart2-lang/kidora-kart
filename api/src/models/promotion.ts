import mongoose, { Schema, type InferSchemaType } from "mongoose";

const schema = new Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  kind: { type: String, enum: ["fixed", "percentage"], required: true },
  value: { type: Number, required: true, min: 1 },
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
