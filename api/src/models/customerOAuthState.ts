import mongoose, { Schema } from "mongoose";

const schema = new Schema({
  _id: { type: String, required: true },
  browserKey: { type: String, required: true },
  returnTo: { type: String, required: true },
  codeVerifier: { type: String, required: true },
  nonce: { type: String, required: true },
  linkUserId: { type: Schema.Types.ObjectId, ref: "users" },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model("CustomerOAuthState", schema);
