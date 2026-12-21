/** Local, isolated regression checks. Run from api/: node --import tsx scripts/test-offer-regressions.mjs */
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";

const databaseUrl = process.env.NEW_DB_URL;
if (!databaseUrl) throw new Error("NEW_DB_URL is required");
const parsed = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
  throw new Error("Regression checks may only run against local MongoDB");
}
const dbName = `ratnavya_offer_regression_${Date.now()}`;
const { default: Product } = await import("../src/models/product.ts");
const { default: Promotion } = await import("../src/models/promotion.ts");
const { calculateCheckoutQuote } = await import("../src/services/checkoutQuote.service.ts");
const { offerLabel } = await import("../src/services/promotion.service.ts");
const { withRequiredTransaction, TransactionUnavailableError } = await import("../src/lib/transaction.ts");
const { update: updateProduct } = await import("../src/controller/admin/adminProduct.controller.ts");

await mongoose.connect(databaseUrl, { dbName });
try {
  assert.equal(mongoose.connection.db.databaseName, dbName);
  const colorId = new Types.ObjectId();
  const categoryId = new Types.ObjectId();
  const product = await Product.create({
    name: "Regression ring", slug: "regression-ring", image: "https://cdn.ratnavya.in/test.webp",
    images: [], colors: [colorId], category: [categoryId], subCategory: [],
    description: "Test product", code: "REG-RING", sku: "REG-RING", price: 499,
    discount_price: 499, stock: 10, status: "active", estimated_delivery_time: "3 days",
    variants: [{ name: "Single", quantity: 1, price: 499, image: "https://cdn.ratnavya.in/test.webp" }],
  });
  const initialVariantId = String(product.variants[0]._id);
  const input = { items: [{ productId: String(product._id), colorId: String(colorId), quantity: 1 }] };
  const baseline = await calculateCheckoutQuote(input);
  assert.equal(baseline.pricing.totalPaise, 49_900);

  await Promotion.create({ code: "SAVE10", kind: "fixed", value: 1000, status: "active", discoverable: true });
  const smallOffer = await calculateCheckoutQuote(input);
  assert.equal(smallOffer.applied, null, "An automatic discount must not raise the payable total");
  assert.equal(smallOffer.pricing.totalPaise, baseline.pricing.totalPaise);

  await Promotion.create({ code: "SAVE60", kind: "fixed", value: 6000, status: "active", discoverable: true });
  const largerOffer = await calculateCheckoutQuote(input);
  assert.equal(largerOffer.applied?.code, "SAVE60");
  assert.equal(largerOffer.pricing.totalPaise, 48_900);
  assert.equal(offerLabel({ kind: "fixed", value: 10_000, title: "", buyQuantity: null, freeQuantity: null, bundlePricePaise: null }), "₹100 off");

  await Promotion.create({ code: "AUTO-WELCOME", kind: "fixed", value: 6000, status: "active", discoverable: false });
  const explicitCode = await calculateCheckoutQuote({ ...input, promoCode: "AUTO-WELCOME" });
  assert.equal(explicitCode.applied?.code, "AUTO-WELCOME");

  let responseStatus = 0;
  await updateProduct({ params: { id: String(product._id) }, body: {
    variants: JSON.stringify([{ _id: initialVariantId, name: "Single", quantity: 1, price: 499,
      image: "https://cdn.ratnavya.in/test.webp" }]),
  }, files: {} }, { status(code) { responseStatus = code; return this; }, json() { return this; } });
  assert.equal(responseStatus, 200);
  const updated = await Product.findById(product._id).lean();
  assert.equal(String(updated.variants[0]._id), initialVariantId, "Editing a variant photo must preserve its ID");

  let workReached = false;
  await assert.rejects(withRequiredTransaction(async (session) => {
    await Promotion.findOneAndUpdate({ code: "SAVE10" }, { $inc: { reservationSerial: 1 } }, { session });
    workReached = true;
  }), TransactionUnavailableError);
  assert.equal(workReached, false, "A standalone MongoDB must never reserve a limited promotion outside a transaction");
  console.log("Offer, variant ID, and transaction regression checks passed");
} finally {
  if (mongoose.connection.db?.databaseName === dbName && dbName.startsWith("ratnavya_offer_regression_")) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}
