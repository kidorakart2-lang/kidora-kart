import "dotenv/config";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";

const url = process.env.NEW_DB_URL || process.env.DB_URL;
await mongoose.connect(url);
const users = mongoose.connection.db.collection("users");
const email = "review-user@local.test";
const password = await bcrypt.hash("ReviewOnly-1234", 10);
let user = await users.findOne({ email });
if (!user) {
  const res = await users.insertOne({
    name: "Review User", email, emailIdentity: email, password, role: "user",
    mobile: "", isMobileVerified: false,
    address: { line1: "", city: "", state: "", pincode: "", country: "India" },
    createdAt: new Date(), updatedAt: new Date(),
  });
  user = { _id: res.insertedId };
}
console.log("TOKEN", jwt.sign({ _id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1d" }));
await mongoose.disconnect();
