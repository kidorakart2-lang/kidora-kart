import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const homeSectionSchema = new Schema({
  schemaVersion: { type: Number, default: 1 },
  type: {
    type: String,
    required: [true, "Section type is required"],
    enum: [
      "category-section",
      "product-section",
      "banner-section",
      "reels-section",
      "image-section",
      "banner",
      "round-categories",
      "square-categories",
      "category-grid",
      "product-slider",
      "product-grid",
      "products-tab",
      "shop-by-price",
      "why-choose-us",
      "testimonial",
      "marquee",
      "shop-by-category",
      "about-story",
      "signature-edit",
      "closing-cta",
      "promo-banner",
      "video",
      "bento-grid",
      "reels",
      "custom",
    ],
  },
  config: { type: Schema.Types.Mixed, default: {} },
  order: { type: Number, default: 0 },
});

const homePageSchema = new Schema(
  {
    sections: { type: [homeSectionSchema], default: [] },
    version: { type: Number, default: 1 },
    revisions: {
      type: [new Schema({
        version: { type: Number, required: true },
        savedAt: { type: Date, required: true },
        sections: { type: [homeSectionSchema], default: [] },
      }, { _id: false })],
      default: [],
      select: false,
    },
  },
  { timestamps: true },
);

export type IHomePage = InferSchemaType<typeof homePageSchema>;

const HomePageModel: Model<IHomePage> = mongoose.model<IHomePage>(
  "homepages",
  homePageSchema,
);

export default HomePageModel;
