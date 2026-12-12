import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const bannerLinkSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["product", "category", "subCategory", "subSubCategory", "external"],
      required: [true, "Link type is required"],
    },
    target: { type: Schema.Types.ObjectId, default: null },
    externalUrl: { type: String, default: null },
    label: { type: String, default: null },
  },
  { _id: false },
);

const bannerImageSchema = new Schema({
  url: { type: String, required: true },
  fileName: String,
  width: Number,
  height: Number,
  size: Number,
  originalWidth: Number,
  originalHeight: Number,
  originalSize: Number,
  mimeType: String,
}, { _id: false });

const bannerSchema = new Schema(
  {
    image: { type: String, required: [true, "image is required"] },
    images: {
      desktop: bannerImageSchema,
      tablet: bannerImageSchema,
      mobile: bannerImageSchema,
    },
    objectPosition: { desktop: String, tablet: String, mobile: String },
    altText: String,
    title: String,
    subtitle: String,
    ctaLabel: String,
    placement: { type: String, enum: ["homepage", "promotional", "category", "video"] },
    startsAt: Date,
    endsAt: Date,
    description: { type: String, required: [true, "description is required"] },
    hideTextButton: { type: Boolean, default: false },
    link: { type: bannerLinkSchema, default: null },
    status: { type: Boolean, default: true },
    order: { type: Number, default: 0, min: 0, max: 1000 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

bannerSchema.index({ status: 1, deletedAt: 1, order: -1 });

export type IBanner = InferSchemaType<typeof bannerSchema>;

const BannerModel: Model<IBanner> = mongoose.model<IBanner>(
  "banners",
  bannerSchema,
);

export default BannerModel;
