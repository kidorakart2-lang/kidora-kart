import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Order from "../../models/order.js";
import AuditLog from "../../models/auditLog.js";
import protect, { adminOnly, csrfProtection } from "../../middleware/authMiddleware.js";
import { fail, success } from "../../utils/responses.js";

const router = Router();
router.use(protect, adminOnly, csrfProtection);
const address = z.object({
  fullName: z.string().trim().min(2).max(100), phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  street: z.string().trim().min(3).max(200), area: z.string().trim().min(2).max(150),
  city: z.string().trim().min(2).max(100), state: z.string().trim().min(2).max(100),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/), landmark: z.string().trim().max(200).optional(),
  instructions: z.string().trim().max(500).optional(),
});
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("details"), shippingAddress: address }),
  z.object({ action: z.literal("note"), note: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.enum(["processing", "shipped", "out_for_delivery", "delivered", "returned"]), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("tracking"), carrier: z.string().trim().min(2).max(80),
    trackingNumber: z.string().trim().regex(/^[A-Za-z0-9._/-]{4,80}$/),
    trackingUrl: z.union([z.string().url().refine((url) => url.startsWith("https://")), z.literal("")]),
  }),
]);

router.patch("/:orderId", async (req, res) => {
  const parsed = input.safeParse(req.body);
  if (!parsed.success) return fail(res, parsed.error.issues[0]?.message ?? "Check order details", 422);
  const admin = req.user;
  if (!admin?._id || !admin.email) return fail(res, "Admin session required", 401);
  const data = parsed.data;
  const saved = await mongoose.connection.transaction(async (session) => {
    const filter: Record<string, unknown> = { orderId: req.params.orderId };
    const set: Record<string, unknown> = {};
    if (data.action === "details") {
      filter.status = { $in: ["pending", "confirmed", "processing", "cod-advance"] };
      // Once shipment was booked, correct its address in the courier dashboard too.
      filter["shipping.shiprocketShipmentId"] = { $in: [null] };
      for (const [key, value] of Object.entries(data.shippingAddress)) set[`shippingAddress.${key}`] = value;
      set["shippingAddress.addressLine1"] = data.shippingAddress.street;
    } else if (data.action === "note") {
      set["notes.internal"] = data.note;
    } else if (data.action === "tracking") {
      filter.status = { $in: ["shipped", "out_for_delivery", "delivered"] };
      filter["shipping.manual"] = true;
      set["shipping.carrier"] = data.carrier;
      set["shipping.trackingNumber"] = data.trackingNumber;
      set["shipping.trackingUrl"] = data.trackingUrl;
    } else {
      const fromStatuses = {
        processing: ["confirmed"],
        shipped: ["processing", "confirmed"],
        out_for_delivery: ["shipped"],
        delivered: ["shipped", "out_for_delivery"],
        returned: ["delivered"],
      } as const;
      filter.status = { $in: fromStatuses[data.action] };
      if (data.action === "processing" || data.action === "shipped") {
        filter["payment.status"] = { $in: ["completed", "cod-advance"] };
      }
      set.status = data.action;
      if (data.action === "shipped") set["shipping.shippedAt"] = new Date();
      if (data.action === "out_for_delivery") set["shipping.outForDeliveryAt"] = new Date();
      if (data.action === "delivered") set["shipping.deliveredAt"] = new Date();
    }
    const note = data.action === "details" ? "Delivery details corrected by admin"
      : data.action === "note" ? "Internal note updated"
      : data.action === "tracking" ? "Manual tracking details corrected"
      : data.note || `Admin marked order ${data.action}`;
    const update: Record<string, unknown> = {
      $set: set,
      $push: {
        statusHistory: {
          status: ["processing", "shipped", "out_for_delivery", "delivered", "returned"].includes(data.action)
            ? data.action
            : `admin_${data.action}`,
          note,
          timestamp: new Date(),
          updatedBy: admin._id,
        },
      },
    };
    const order = await Order.findOneAndUpdate(filter, update, { new: true, runValidators: true, session });
    if (!order) return null;
    await AuditLog.create([{ action: "order_fulfillment", adminId: admin._id, adminEmail: admin.email,
      ip: req.ip, details: { orderId: order.orderId, event: data.action },
    }], { session });
    return order;
  });
  return saved ? success(res, saved, "Order updated") : fail(res, "Order changed or this action is unavailable in its current state. Refresh and try again.", 409);
});
export default router;
