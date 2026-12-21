import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const SETTINGS_ID = "global"

export const DEFAULT_MARQUEE_ITEMS = [
  "Fashion Jewellery",
  "Timeless Craftsmanship",
  "Made for Every Moment",
  "Elegance in Every Detail",
]

const storeSettingsSchema = new Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    // Fixed single-document ID — always upsert with _id: "global"
    storePickupPincode: {
      type: String,
      default: "",
      validate: {
        validator: (v: string) => !v || /^\d{6}$/.test(v),
        message: "Pickup pincode must be a valid 6-digit pincode",
      },
    },
    // Announces lines in the black scrolling strip above the header.
    marquee: {
      enabled: { type: Boolean, default: true },
      items: {
        type: [String],
        default: DEFAULT_MARQUEE_ITEMS,
      },
    },
  },
  {
    timestamps: true,
  },
);

export type IStoreSettings = InferSchemaType<typeof storeSettingsSchema>;

const StoreSettings = mongoose.model<IStoreSettings>(
  "StoreSettings",
  storeSettingsSchema,
);

export default StoreSettings;
