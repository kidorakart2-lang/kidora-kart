import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Order from "../../models/order.js";
import AuditLog from "../../models/auditLog.js";
import protect, { adminOnly, csrfProtection } from "../../middleware/authMiddleware.js";
import { fail, success } from "../../utils/responses.js";

const router = Router();
router.use(protect, adminOnly, csrfProtection);
const orderId = z.string().min(3).max(80);
const optionalReference = z.string().trim().min(3).max(100).optional();
const shipment = z.object({
  orderId,
  carrier: z.string().trim().min(2).max(80),
  trackingNumber: z.string().trim().regex(/^[A-Za-z0-9._/-]{4,80}$/),
  trackingUrl: z.string().url().refine((value) => value.startsWith("https://")).optional(),
  shiprocketOrderId: z.number().int().positive().optional(),
  shiprocketShipmentId: z.number().int().positive().optional(),
  fulfillmentCostPaise: z.number().int().nonnegative().optional(),
});
const collection = z.object({
  orderId,
  amountPaise: z.number().int().positive(),
  reference: optionalReference,
});

async function audit(adminId: mongoose.Types.ObjectId, adminEmail: string, ip: string | undefined,
  details: Record<string, unknown>, session: mongoose.ClientSession) {
  await AuditLog.create([{ action: "order_fulfillment", adminId, adminEmail, ip, details }], { session });
}

router.post("/shipment", async (req, res) => {
  const parsed = shipment.safeParse(req.body);
  if (!parsed.success) return fail(res, parsed.error.issues[0]?.message ?? "Check shipment details", 422);
  const admin = req.user;
  if (!admin?._id || !admin.email) return fail(res, "Admin session required", 401);
  const { orderId: number, carrier, trackingNumber, trackingUrl, shiprocketOrderId, shiprocketShipmentId, fulfillmentCostPaise } = parsed.data;
  const saved = await mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const order = await Order.findOneAndUpdate({
      orderId: number, status: { $in: ["confirmed", "processing"] }, "shipping.shiprocketShipmentId": { $in: [null] },
      "payment.status": { $in: ["completed", "cod-advance"] },
    }, {
      $set: {
        status: "shipped", "shipping.manual": true, "shipping.carrier": carrier, "shipping.trackingNumber": trackingNumber,
        "shipping.trackingUrl": trackingUrl ?? "", "shipping.shippedAt": now,
        ...(shiprocketOrderId ? { "shipping.shiprocketOrderId": shiprocketOrderId } : {}),
        ...(shiprocketShipmentId ? { "shipping.shiprocketShipmentId": shiprocketShipmentId } : {}),
        ...(fulfillmentCostPaise != null ? { "shipping.fulfillmentCostPaise": fulfillmentCostPaise } : {}),
      },
      $push: { statusHistory: { status: "shipped", timestamp: now, note: "Manual shipment recorded", updatedBy: admin._id } },
    }, { new: true, session });
    if (!order) return null;
    await audit(admin._id, admin.email, req.ip, { orderId: number, event: "shipment_recorded", carrier, trackingNumber }, session);
    return order;
  });
  return saved ? success(res, saved, "Shipment recorded") : fail(res, "Order is not ready for manual shipment", 409);
});

router.post("/collect-cod", async (req, res) => {
  const parsed = collection.safeParse(req.body);
  if (!parsed.success) return fail(res, parsed.error.issues[0]?.message ?? "Check the collection", 422);
  const admin = req.user;
  if (!admin?._id || !admin.email) return fail(res, "Admin session required", 401);
  const { orderId: number, amountPaise, reference } = parsed.data;
  const saved = await mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const order = await Order.findOneAndUpdate({
      orderId: number, status: { $in: ["shipped", "out_for_delivery", "delivered"] }, "shipping.manual": true,
      "payment.collectionMethod": "cod", "payment.status": "cod-advance",
      "payment.codCollectedAt": { $exists: false }, "pricing.dueOnDeliveryPaise": amountPaise,
    }, {
      $set: {
        "payment.codCollectedAt": now, "payment.codCollectionReference": reference ?? "",
        "payment.status": "completed",
      },
    }, { new: true, session });
    if (!order) return null;
    await audit(admin._id, admin.email, req.ip, { orderId: number, event: "cod_collected", amountPaise, reference }, session);
    return order;
  });
  return saved ? success(res, saved, "COD balance recorded") : fail(res, "COD balance or order state does not match", 409);
});

router.post("/remit-cod", async (req, res) => {
  const parsed = z.object({ orderId, reference: z.string().trim().min(3).max(100) }).safeParse(req.body);
  if (!parsed.success) return fail(res, parsed.error.issues[0]?.message ?? "Enter a remittance reference", 422);
  const admin = req.user;
  if (!admin?._id || !admin.email) return fail(res, "Admin session required", 401);
  const saved = await mongoose.connection.transaction(async (session) => {
    const order = await Order.findOneAndUpdate({
      orderId: parsed.data.orderId, "shipping.manual": true,
      "payment.codCollectedAt": { $exists: true }, "payment.codRemittedAt": { $exists: false },
    }, { $set: { "payment.codRemittedAt": new Date(), "payment.codRemittanceReference": parsed.data.reference } },
    { new: true, session });
    if (!order) return null;
    await audit(admin._id, admin.email, req.ip, { orderId: parsed.data.orderId,
      event: "cod_remitted", reference: parsed.data.reference }, session);
    return order;
  });
  return saved ? success(res, saved, "COD remittance recorded") : fail(res, "COD has not been collected or was already remitted", 409);
});

export default router;
