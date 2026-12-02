import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  version: { type: Number, default: 0 },
  updatedAt: Date,
});
export default mongoose.model("StorefrontRevision", schema);
