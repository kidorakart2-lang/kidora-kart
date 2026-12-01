import mongoose, { Schema } from "mongoose";

const schema = new Schema({
  _id: { type: String, required: true },
  browserKey: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: "users", default: null },
  quoteId: { type: String, required: true },
  termsHash: { type: String, required: true },
  quoteExpiresAt: { type: Date, required: true },
  requestedItems: [{
    _id: false, productId: { type: String, required: true }, colorId: { type: String, required: true },
    variantId: String, quantity: { type: Number, required: true },
  }],
  purchaseType: { type: String, enum: ["cart", "direct"], required: true },
  paymentMethod: { type: String, enum: ["online", "cod"], required: true },
  promoCode: String,
  shippingAddress: {
    fullName: String, phone: String, email: String, area: String, street: String,
    city: String, state: String, pincode: String, landmark: String, instructions: String, country: String,
  },
  giftWrap: Boolean,
  deductAccountCart: Boolean,
  isGift: Boolean,
  giftMessage: String,
  personalizedName: String,
  notes: String,
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

export default mongoose.model("CheckoutIntent", schema);
