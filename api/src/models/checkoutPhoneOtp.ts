import mongoose, { Schema } from "mongoose";

const checkoutPhoneOtpSchema = new Schema({
  _id: { type: String, required: true }, // HMAC of the normalized phone number
  attemptId: String,
  challengeId: String,
  providerSessionId: String,
  codeExpiresAt: Date,
  resendAt: { type: Date, required: true },
  checkCount: Number,
  sendCount: { type: Number, required: true },
  sendWindowEndsAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model("CheckoutPhoneOtp", checkoutPhoneOtpSchema);
