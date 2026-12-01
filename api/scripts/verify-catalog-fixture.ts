import assert from "node:assert/strict";
import mongoose from "mongoose";

const url = process.env.CATALOG_TEST_DB_URL;
if (!url) throw new Error("Set CATALOG_TEST_DB_URL to an isolated local MongoDB database");
const parsed = new URL(url);
if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ratnavya_catalog_fixture") {
  throw new Error("Catalog fixture only runs against 127.0.0.1/ratnavya_catalog_fixture");
}

await mongoose.connect(url);
try {
  const { default: Product } = await import("../src/models/product.js");
  const { validateAndPriceCart, CartValidationError } = await import("../src/services/cartValidation.service.js");
  const { colorGalleries } = await import("../src/controller/admin/adminProduct.controller.js");
  const productId = new mongoose.Types.ObjectId();
  const colourA = new mongoose.Types.ObjectId();
  const colourB = new mongoose.Types.ObjectId();
  const categoryId = new mongoose.Types.ObjectId();
  const resolved = colorGalleries(JSON.stringify([
    { colorId: String(colourA), images: [{ upload: "images", index: 0 }, { url: "https://cdn.ratnavya.in/fixture/rose-side.jpg" }] },
  ]), [String(colourA), String(colourB)], [
    "https://cdn.ratnavya.in/fixture/default.jpg",
    "https://cdn.ratnavya.in/fixture/rose.jpg",
    "https://cdn.ratnavya.in/fixture/rose-side.jpg",
  ], undefined, ["https://cdn.ratnavya.in/fixture/rose.jpg"]);
  assert.deepEqual(resolved[0]?.images, [
    "https://cdn.ratnavya.in/fixture/rose.jpg",
    "https://cdn.ratnavya.in/fixture/rose-side.jpg",
  ]);
  assert.throws(() => colorGalleries([{ colorId: String(colourA), images: [{ url: "https://foreign.example/a.jpg" }] }],
    [String(colourA)], ["https://cdn.ratnavya.in/fixture/default.jpg"]));
  assert.throws(() => colorGalleries([{ colorId: String(colourB), images: [{ upload: "images", index: 3 }] }],
    [String(colourB)], ["https://cdn.ratnavya.in/fixture/default.jpg"], undefined, []));

  const product = new Product({
    _id: productId,
    name: "Fixture earrings",
    slug: `fixture-earrings-${productId}`,
    image: "https://cdn.ratnavya.in/fixture/default.jpg",
    images: ["https://cdn.ratnavya.in/fixture/rose.jpg", "https://cdn.ratnavya.in/fixture/rose-side.jpg"],
    colors: [colourA, colourB],
    colorGalleries: resolved,
    category: [categoryId],
    description: "Fixture description",
    code: `F${String(productId).slice(-8).toUpperCase()}`,
    price: 700,
    discount_price: 650,
    stock: 10,
    estimated_delivery_time: "5 days",
    status: "active",
    shortDescription: "retired",
    weight: "500",
    isFeatured: true,
  });
  assert.equal(product.get("shortDescription"), undefined);
  assert.equal(product.get("weight"), undefined);
  assert.equal(product.get("isFeatured"), undefined);
  await product.save();
  const byColour = await validateAndPriceCart([{ productId: String(productId), colorId: String(colourA), quantity: 2 }]);
  assert.equal(byColour[0]?.image, "https://cdn.ratnavya.in/fixture/rose.jpg");
  assert.equal(byColour[0]?.images.length, 2);
  const fallback = await validateAndPriceCart([{ productId: String(productId), colorId: String(colourB), quantity: 1 }]);
  assert.equal(fallback[0]?.image, "https://cdn.ratnavya.in/fixture/default.jpg");
  await assert.rejects(
    validateAndPriceCart([{ productId: String(productId), colorId: String(colourA), quantity: 11 }]),
    (error) => error instanceof CartValidationError && error.items[0]?.type === "product_limit",
  );
  await Product.deleteOne({ _id: productId });
  console.log("Catalog fixture passed: colour cover, fallback and 10-unit limit");
} finally {
  await mongoose.disconnect();
}
