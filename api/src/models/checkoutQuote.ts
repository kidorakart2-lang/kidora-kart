import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const quoteItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "products", required: true },
    colorId: { type: Schema.Types.ObjectId, ref: "colors", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "variants" },
    name: { type: String, required: true },
    thumbnailUrl: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    lineSubtotalPaise: { type: Number, required: true, min: 0 },
    lineDiscountPaise: { type: Number, default: 0, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
    sku: { type: String },
    variantName: { type: String, default: null },
  },
  { _id: false },
);

const checkoutQuoteSchema = new Schema(
  {
    quoteId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "users", default: null, index: true },
    browserKey: { type: String, select: false },
    requestedItems: [{
      _id: false,
      productId: String,
      colorId: String,
      variantId: String,
      quantity: Number,
    }],
    termsHash: String,
    purchaseType: {
      type: String,
      enum: ["cart", "direct"],
      required: true,
    },
    items: { type: [quoteItemSchema], required: true },
    pricing: {
      currency: { type: String, required: true, default: "INR" },
      version: { type: String, required: true },
      subtotalPaise: { type: Number, required: true, min: 0 },
      promoDiscountPaise: { type: Number, required: true, default: 0, min: 0 },
      giftWrapPaise: { type: Number, required: true, default: 0, min: 0 },
      deliveryFeePaise: { type: Number, required: true, default: 0, min: 0 },
      totalPaise: { type: Number, required: true, min: 0 },
      dueNowPaise: { type: Number, required: true, min: 0 },
      dueOnDeliveryPaise: { type: Number, required: true, min: 0 },
    },
    paymentMethod: {
      type: String,
      enum: ["online", "cod"],
      required: true,
    },
    pincode: { type: String, default: null },
    promoCode: String,
    status: {
      type: String,
      enum: ["open", "submitted", "expired"],
      default: "open",
      index: true,
    },
    policyVersion: { type: String, required: true },
    checkoutVersion: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

checkoutQuoteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
checkoutQuoteSchema.index({ userId: 1, createdAt: -1 });

export type ICheckoutQuote = InferSchemaType<typeof checkoutQuoteSchema>;

const CheckoutQuoteModel = (mongoose.models.checkout_quotes ??
  mongoose.model("checkout_quotes", checkoutQuoteSchema)) as Model<ICheckoutQuote>;

export default CheckoutQuoteModel;
