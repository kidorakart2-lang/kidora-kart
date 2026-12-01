import assert from "node:assert/strict";
import mongoose from "mongoose";

const url = process.env.CHECKOUT_TEST_DB_URL;
if (!url) throw new Error("Set CHECKOUT_TEST_DB_URL to an isolated local MongoDB database");
const parsed = new URL(url);
if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/ratnavya_checkout_fixture") {
  throw new Error("Checkout fixture only runs against 127.0.0.1/ratnavya_checkout_fixture");
}
process.env.NEW_DB_URL = url;
process.env.JWT_SECRET = "checkout-fixture-only";
process.env.RAZORPAY_KEY_ID = "";
process.env.RAZORPAY_KEY_SECRET = "";

await mongoose.connect(url);
try {
  const { default: Order } = await import("../src/models/order.js");
  const { default: Product } = await import("../src/models/product.js");
  const { cancelCheckoutOrder } = await import("../src/services/checkoutCancellation.service.js");
  const { CheckoutQuoteError } = await import("../src/services/checkoutQuote.service.js");
  const userId = new mongoose.Types.ObjectId();
  const productId = new mongoose.Types.ObjectId();
  const colorId = new mongoose.Types.ObjectId();
  const address = {
    fullName: "Fixture Buyer", phone: "9999999999", email: "",
    area: "Fixture Area", street: "Fixture Street", city: "Jaipur",
    state: "Rajasthan", pincode: "302001",
  };
  const product = await Product.create({
    _id: productId, name: "Fixture earrings", slug: `fixture-checkout-${productId}`,
    image: "https://cdn.ratnavya.in/fixture/default.jpg", colors: [colorId],
    category: [new mongoose.Types.ObjectId()], description: "Fixture description",
    code: `C${String(productId).slice(-8).toUpperCase()}`, price: 700,
    discount_price: 650, stock: 8, estimated_delivery_time: "5 days", status: "active",
  });
  const makeOrder = (suffix: string, paid: boolean) => ({
    orderId: `FIXTURE-${suffix}-${productId}`, checkoutIntentId: `fixture-${suffix}-${productId}`,
    userId, purchaseType: "direct" as const,
    items: [{ productId, colorId, name: product.name, quantity: 2,
      priceAtPurchase: 650, subtotal: 1300 }],
    pricing: { subtotal: 1300, total: 1300, advance: 50, dueNowPaise: 5000,
      dueOnDeliveryPaise: 125000 },
    shippingAddress: address,
    payment: { method: "cod" as const, collectionMethod: "cod" as const,
      status: paid ? "cod-advance" as const : "pending" as const,
      verified: paid, codAdvance: true,
      razorpay: paid ? { orderId: "order_fixture", paymentId: "pay_fixture" } : {} },
    status: paid ? "confirmed" as const : "pending" as const,
  });
  const pending = await Order.create(makeOrder("unpaid", false));
  const paid = await Order.create(makeOrder("paid", true));
  try {
    const unpaidResult = await cancelCheckoutOrder(pending.orderId, "customer", "Changed mind", String(userId));
    assert.equal(unpaidResult?.status, "cancelled");
    assert.equal(unpaidResult?.cancellation?.refundStatus, undefined);
    assert.equal((await Product.findById(productId))?.stock, 8);
    const paidResult = await cancelCheckoutOrder(paid.orderId, "customer", "Changed mind", String(userId));
    assert.equal(paidResult?.status, "cancelled");
    assert.equal(paidResult?.cancellation?.refundAmount, 50);
    assert.equal(paidResult?.cancellation?.refundStatus, "failed");
    assert.equal((await Product.findById(productId))?.stock, 10);
    await assert.rejects(cancelCheckoutOrder(paid.orderId, "customer", undefined, String(userId)),
      (error) => error instanceof CheckoutQuoteError && error.code === "ORDER_NOT_CANCELLABLE");
    assert.equal((await Product.findById(productId))?.stock, 10);
    console.log("Checkout cancellation fixture passed: unpaid stock, COD advance and retry safety");
  } finally {
    await Order.deleteMany({ _id: { $in: [pending._id, paid._id] } });
    await Product.deleteOne({ _id: productId });
  }
} finally {
  await mongoose.disconnect();
}
