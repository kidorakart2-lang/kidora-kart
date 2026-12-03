// HTTP regression checks with in-memory model doubles; no database, gateway,
// email or courier requests are made. Run: pnpm --filter api exec tsx scripts/verify-admin-order-controls.mjs
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "isolated-admin-regression-check";
const { default: router } = await import("../src/routes/admin/orderManagement.routes.ts");
const { default: User } = await import("../src/models/user.ts");
const { default: Order } = await import("../src/models/order.ts");
const { default: AuditLog } = await import("../src/models/auditLog.ts");
const { default: protect } = await import("../src/middleware/authMiddleware.ts");
const { default: cacheRouter } = await import("../src/routes/admin/cache.routes.ts");
const { default: Revision } = await import("../src/models/storefrontRevision.ts");
const { env } = await import("../src/config/env.ts");

const adminId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();
let record;
let auditCount = 0;
const originals = [User.findById, Order.findOneAndUpdate, AuditLog.create, mongoose.connection.transaction, Revision.updateOne];
const originalCacheConfig = [env.FRONTEND_URL, env.REVALIDATE_SECRET];
User.findById = (id) => ({ select: () => ({ lean: async () => ({
  _id: id, role: String(id) === String(adminId) ? "admin" : "user",
  email: "test@example.com", status: true, googleId: "private-google-id",
}) }) });
const get = (object, key) => key.split(".").reduce((value, part) => value?.[part], object);
const set = (object, key, value) => {
  const parts = key.split("."); const last = parts.pop();
  const target = parts.reduce((value, part) => value[part] ??= {}, object);
  target[last] = value;
};
Order.findOneAndUpdate = async (filter, update) => {
  if (!Object.entries(filter).every(([key, expected]) => {
    const value = get(record, key);
    return expected && typeof expected === "object" && "$in" in expected
      ? expected.$in.some((item) => item === value || item === null && value == null)
      : expected === value;
  })) return null;
  for (const [key, value] of Object.entries(update.$set)) set(record, key, value);
  record.statusHistory.push(update.$push.statusHistory);
  return structuredClone(record);
};
AuditLog.create = async () => { auditCount += 1; };
mongoose.connection.transaction = async (callback) => callback({});
const app = express();
app.use(express.json(), cookieParser());
app.use("/api/admin/orders/manage", router);
app.use("/api/admin/cache", cacheRouter);
let forwardedRefreshes = 0;
let revisions = 0;
Revision.updateOne = async () => { revisions += 1; };
app.post("/mock-storefront/api/revalidate", (req, res) => {
  assert.equal(req.headers.authorization, "Bearer cache-regression-only");
  forwardedRefreshes += 1;
  res.json({ success: true, revalidated: req.body.tags });
});
app.get("/api/website/profile-proof", protect, (req, res) => res.json(req.user));
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
env.FRONTEND_URL = `${base}/mock-storefront`;
env.REVALIDATE_SECRET = "cache-regression-only";
const token = (id) => jwt.sign({ _id: String(id) }, process.env.JWT_SECRET, { expiresIn: "1m" });
const call = (body, role = "admin", csrf = true) => fetch(`${base}/api/admin/orders/manage/ORD-TEST`, {
  method: "PATCH", headers: { "Content-Type": "application/json",
    ...(role ? { Authorization: `Bearer ${token(role === "admin" ? adminId : customerId)}` } : {}),
    ...(csrf ? { Cookie: "csrfToken=proof", "x-csrf-token": "proof" } : {}),
  }, body: JSON.stringify(body),
});
try {
  record = { orderId: "ORD-TEST", status: "confirmed", payment: { status: "completed" },
    shipping: { manual: true }, pricing: { totalPaise: 129900 }, statusHistory: [] };
  assert.equal((await call({ action: "processing" }, null)).status, 401);
  assert.equal((await call({ action: "processing" }, "user")).status, 403);
  assert.equal((await call({ action: "processing" }, "admin", false)).status, 403);
  assert.equal(auditCount, 0);
  assert.equal((await call({ action: "delivered" })).status, 409, "cannot deliver before shipment");
  assert.equal((await call({ action: "processing", pricing: { totalPaise: 1 } })).status, 200);
  assert.equal(record.pricing.totalPaise, 129900, "client cannot rewrite payment totals");
  assert.equal((await call({ action: "processing" })).status, 409, "duplicate transition rejected");
  const address = { fullName: "Test Person", phone: "9999999999", email: "", street: "Flat 12, Test Street",
    area: "Test Area", city: "Jodhpur", state: "Rajasthan", pincode: "342001" };
  assert.equal((await call({ action: "details", shippingAddress: { ...address, pincode: "bad" } })).status, 422);
  assert.equal((await call({ action: "details", shippingAddress: address })).status, 200);
  assert.equal((await call({ action: "shipped" })).status, 200, "processing can move to shipped");
  assert.equal((await call({ action: "out_for_delivery" })).status, 200, "shipped can move to out for delivery");
  assert.equal((await call({ action: "details", shippingAddress: address })).status, 409);
  assert.equal((await call({ action: "tracking", carrier: "Delhivery", trackingNumber: "TEST1234", trackingUrl: "javascript:alert(1)" })).status, 422);
  assert.equal((await call({ action: "tracking", carrier: "Delhivery", trackingNumber: "TEST1234", trackingUrl: "https://example.com/tracking" })).status, 200);
  assert.equal((await call({ action: "delivered" })).status, 200);
  assert.equal((await call({ action: "delivered" })).status, 409);
  assert.equal((await call({ action: "note", note: "Private warehouse note" })).status, 200);
  assert.equal(record.statusHistory.at(-1).note, "Internal note updated");
  assert.equal((await call({ action: "returned" })).status, 200);
  assert.equal(record.payment.status, "completed", "a return must not fabricate a gateway refund");
  assert.equal(auditCount, 8);
  const profile = await (await fetch(`${base}/api/website/profile-proof`, { headers: { Authorization: `Bearer ${token(customerId)}` } })).json();
  assert.equal(profile.hasGoogleSignIn, true);
  assert.equal(profile.googleId, undefined);
  const refresh = (headers = {}) => fetch(`${base}/api/admin/cache/revalidate`, { method: "POST",
    headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ tags: ["homepage"] }) });
  assert.equal((await refresh()).status, 401);
  assert.equal(forwardedRefreshes, 0);
  const refreshed = await refresh({ Authorization: `Bearer ${token(adminId)}`, Cookie: "csrfToken=proof", "x-csrf-token": "proof" });
  assert.equal(refreshed.status, 200);
  assert.deepEqual((await refreshed.json()).revalidated, ["homepage"]);
  assert.equal(forwardedRefreshes, 1);
  assert.equal(revisions, 1, "successful invalidation persists a shared browser revision");
  console.log("Admin HTTP regressions passed: authorization, CSRF, state transitions, validation, immutable totals, audit trail and Google-link privacy.");
  console.log("Cache regressions passed: authenticated relay, server-only credential forwarding and shared revision update.");
} finally {
  await new Promise((resolve) => server.close(resolve));
  [User.findById, Order.findOneAndUpdate, AuditLog.create, mongoose.connection.transaction, Revision.updateOne] = originals;
  [env.FRONTEND_URL, env.REVALIDATE_SECRET] = originalCacheConfig;
}
