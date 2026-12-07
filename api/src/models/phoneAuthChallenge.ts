import mongoose, { Schema } from "mongoose";

const schema = new Schema({
  _id: { type: String, required: true },
  challengeId: String,
  browserKey: String,
  purpose: String,
  linkUserId: String,
  codeDigest: String,
  codeExpiresAt: Date,
  messageId: String,
  deliveryStatus: String,
  sentAt: Date,
  deliveredAt: Date,
  readAt: Date,
  deliveryError: String,
  deliveryUpdatedAt: Date,
  consentedAt: Date,
  consentVersion: String,
  resendAt: Date,
  attempts: Number,
  sendCount: Number,
  sendWindowEndsAt: Date,
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model("PhoneAuthChallenge", schema);
