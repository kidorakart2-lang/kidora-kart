import type { Request, Response } from "express";
import crypto from "crypto";
import Order from "../../models/order.js";
import Product from "../../models/product.js";
import { sendEmail } from "../../lib/nodemailer.js";
import { hashOtp } from "../../lib/jwt.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { razorpayClient, razorpayRequest, type GatewayPayment } from "../../lib/razorpayGateway.js";
import { CheckoutQuoteError } from "../../services/checkoutQuote.service.js";
import { prepareOrderPayment, reconcileOrderPayment, settleCapturedPayment } from "../../services/orderPayment.service.js";
import { cancelCheckoutOrder } from "../../services/checkoutCancellation.service.js";
import {
  cancelOrderOrRto as shiprocketCancelOrRto,
  requestReturnOrder as shiprocketRequestRto,
} from "../../lib/shiprocket.js";
import { generateOTP, type RefundResponse } from "./order.helpers.js";
import {
  handleRefundCreated,
  handleRefundProcessed,
  handleRefundFailed,
  handlePaymentCaptured,
  handlePaymentFailed,
} from "./order.webhook.js";


/**
 * Guest checkout deliberately has no account session. The order is scoped to
 * an opaque token returned once at creation; only its SHA-256 hash is stored.
 */
const hashGuestToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");


const getGuestToken = (req: Request): string | null => {
  const headerToken = req.headers["x-guest-token"];
  if (typeof headerToken === "string" && headerToken.trim()) {
    return headerToken.trim();
  }
  const authorization = req.headers.authorization;
  if (authorization?.startsWith("Guest ")) {
    return authorization.slice(6).trim() || null;
  }
  return null;
};

/** Find an order only when the caller presents that order's guest token. */
const findGuestOrder = (req: Request, orderId: string) => {
  const token = getGuestToken(req);
  if (!token || !orderId) return null;
  return Order.findOne({
    orderId,
    guestCheckout: true,
    guestAccessTokenHash: hashGuestToken(token),
    guestAccessTokenExpiresAt: { $gt: new Date() },
  });
};

function paymentError(res: Response, error: unknown) {
  if (error instanceof CheckoutQuoteError) {
    res.status(error.status).json({ success: false, code: error.code, message: error.message });
    return;
  }
  logger.warn("Order payment service is temporarily unavailable");
  res.status(503).json({ success: false, message: "Payment is temporarily unavailable. Your order is saved." });
}

export const createRazorpayOrder = async (req: Request, res: Response): Promise<void> => {
  const orderId = req.body?.orderId;
  if (typeof orderId !== "string" || !orderId) {
    res.status(400).json({ success: false, message: "Order reference is required" });
    return;
  }
  try {
    const order = req.user?._id ? await Order.findOne({ orderId, userId: req.user._id }) : await findGuestOrder(req, orderId);
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    const payment = await prepareOrderPayment(order, Boolean(order.payment?.razorpay?.orderId));
    res.json({ success: true, orderId, ...payment });
  } catch (error) {
    paymentError(res, error);
  }
};

export const retryPayment = async (req: Request, res: Response): Promise<void> => {
  req.body = { orderId: req.params.orderId };
  await createRazorpayOrder(req, res);
};

export const verifyPayment = async (req: Request, res: Response): Promise<void> => {
  const { razorpay_order_id: gatewayOrderId, razorpay_payment_id: paymentId,
    razorpay_signature: signature, orderId } = req.body ?? {};
  if (!env.RAZORPAY_KEY_SECRET || typeof orderId !== "string" ||
      typeof gatewayOrderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(gatewayOrderId) ||
      typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature)) {
    res.status(400).json({ success: false, message: "Invalid payment confirmation" });
    return;
  }
  try {
    const order = req.user?._id ? await Order.findOne({ orderId, userId: req.user._id }) : await findGuestOrder(req, orderId);
    if (!order || order.payment?.razorpay?.orderId !== gatewayOrderId) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    const expected = crypto.createHmac("sha256", env.RAZORPAY_KEY_SECRET).update(gatewayOrderId + "|" + paymentId).digest();
    if (!crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
      res.status(400).json({ success: false, message: "Payment verification failed" });
      return;
    }
    const payment = await razorpayRequest<GatewayPayment>("/payments/" + encodeURIComponent(paymentId));
    if (payment.id !== paymentId || payment.order_id !== gatewayOrderId) {
      res.status(409).json({ success: false, message: "Payment does not match the order" });
      return;
    }
    if (payment.status !== "captured") {
      res.status(409).json({ success: false, code: "PAYMENT_PENDING", message: "Payment is being checked. You can track it from your orders." });
      return;
    }
    const result = await settleCapturedPayment(payment, orderId);
    if (result.status !== "confirmed") {
      res.status(409).json({
        success: false, code: result.status === "refund_pending" ? "REFUND_PENDING" : "PAYMENT_MISMATCH",
        message: result.status === "refund_pending" ? "Payment was received and a refund is pending." : "Payment does not match the order.",
      });
      return;
    }
    res.json({ success: true, order: {
      orderId, status: result.order.status, packageId: result.order.packageId,
      deliveryOTP: result.deliveryOTP, alreadyVerified: !result.changed,
    } });
  } catch (error) {
    paymentError(res, error);
  }
};

// 5. Get User Orders
export const getUserOrders = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const status = req.query.status as string | undefined;
    const page = req.query.page as string | undefined ?? "1";
    const limit = req.query.limit as string | undefined ?? "10";

    const query: Record<string, unknown> = { userId };
    if (status) query.status = status;

    const pageNum = Number(page);
    const limitNum = Math.min(Number(limit), 100);

    const orders = await Order.find(query)
      .sort({ createdAt: -1 }) // TODO: frontend OrderData uses createdAt for display
      .limit(limitNum)
      .skip((pageNum - 1) * limitNum)
      .populate("items.productId", "name images slug")
      .lean();

    const count = await Order.countDocuments(query);

    res.status(200).json({
      success: true,
      orders,
      totalPages: Math.ceil(count / limitNum),
      currentPage: pageNum,
      totalOrders: count,
    });
  } catch (error) {
    logger.error(error, "Get User Orders Error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch orders",           error: "Internal Server Error",
    });
  }
};

// 6. Get Single Order
export const getOrderById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const order = await Order.findOne({ orderId, userId })
      .populate("items.productId", "name images slug")
      .select("-payment.razorpay.signature") // TODO: frontend OrderData uses createdAt, updatedAt for display
      .populate("items.colorId", "name code")
      .lean();

    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    res.status(200).json({ success: true, order });
  } catch (error) {
    logger.error(error, "Get Order Error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch order",           error: "Internal Server Error",
    });
  }
};

export const getOrder = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params;
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const filter: { orderId: string; userId?: string } = { orderId: String(orderId) };
    if (req.user?.role !== "admin" && req.user?.role !== "delivery") {
      filter.userId = userId;
    }

    const order = await Order.findOne(filter)
      .populate("items.productId", "name images slug")
      .populate("items.colorId", "name code")
      .select("-payment.razorpay.signature") // TODO: frontend OrderData uses createdAt, updatedAt for display
      .lean();

    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    res.status(200).json({ success: true, order });
  } catch (error) {
    logger.error(error, "Get Order Error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch order",           error: "Internal Server Error",
    });
  }
};

// 6b. Get Guest Order — scoped to the guest order token only.
export const getGuestOrder = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.params as { orderId: string };
    const orderQuery = findGuestOrder(req, orderId);
    if (!orderQuery) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    const order = await orderQuery
      .populate("items.productId", "name images slug")
      .populate("items.colorId", "name code")
      .select("-payment.razorpay.signature")
      .lean();

    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    res.status(200).json({ success: true, order });
  } catch (error) {
    logger.error(error, "Get Guest Order Error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch order",
    });
  }
};

export const attachLegacyGuestOrder = async (req: Request, res: Response): Promise<void> => {
  const userId = req.user?._id;
  const orderId = String(req.params.orderId);
  const token = getGuestToken(req);
  if (!userId || req.user?.role !== "user" || !token) {
    res.status(401).json({ success: false, message: "Sign in and open the original order link to continue." });
    return;
  }
  const scope = {
    orderId, guestCheckout: true, guestAccessTokenHash: hashGuestToken(token),
    guestAccessTokenExpiresAt: { $gt: new Date() },
  };
  const linked = await Order.findOneAndUpdate({ ...scope, userId: null },
    { $set: { userId, guestClaimedAt: new Date() } }, { new: true }).select("orderId").lean();
  if (!linked && !await Order.exists({ ...scope, userId })) {
    res.status(404).json({ success: false, message: "This order could not be linked." });
    return;
  }
  res.json({ success: true, orderId });
};

// 7. Cancel Order
export const cancelOrder = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params;
    const { reason } = req.body as { reason?: string };
    if (typeof orderId !== "string" || !orderId) {
      res.status(400).json({ success: false, message: "Order ID is required" });
      return;
    }
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const order = await Order.findOne({ orderId, userId });
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    if (order.checkoutIntentId) {
      const cancelled = await cancelCheckoutOrder(orderId, "customer", reason, String(userId));
      res.status(200).json({ success: true, message: "Order cancelled successfully", order: cancelled });
      if (cancelled?.shippingAddress?.email) {
        sendEmail(cancelled.shippingAddress.email, "orderCancelled", {
          user: { name: cancelled.shippingAddress.fullName, email: cancelled.shippingAddress.email },
          order: {
            _id: cancelled._id, orderId: cancelled.orderId, createdAt: cancelled.createdAt,
            pricing: cancelled.pricing, cancellation: cancelled.cancellation,
            shippingAddress: cancelled.shippingAddress, pendingStatus: Boolean(cancelled.payment?.status),
          },
        }).catch((error) => logger.error(error, "Failed to send cancellation email"));
      }
      return;
    }

    // Allow cancellation for pending (unpaid) and confirmed (paid but not yet shipped) orders
    const cancellableStatuses = ["pending", "confirmed"];
    if (!cancellableStatuses.includes(order.status)) {
      res.status(400).json({ success: false, message: "Order cannot be cancelled in its current state" });
      return;
    }

    const orderCreatedAt = new Date(order.createdAt);
    const currentTime = new Date();
    const timeDifference = currentTime.getTime() - orderCreatedAt.getTime();
    const twelveHoursInMs = 12 * 60 * 60 * 1000;

    // 12-hour window only applies to paid/confirmed orders — pending (unpaid) orders can always be cancelled
    if (
      order.status === "confirmed" &&
      timeDifference > twelveHoursInMs
    ) {
      res.status(400).json({
        success: false,
        message: "Order can only be cancelled within 12 hours of placement",
      });
      return;
    }

    order.status = "cancelled";
    order.cancellation = {
      reason,
      cancelledBy: "customer",
      cancelledAt: new Date(),
    };

    if (order.payment?.status !== "pending") {
      const refundAmount = order.payment?.codAdvance
        ? (order.pricing?.advance ?? 0)
        : (order.pricing?.total ?? 0);

      // O12: Validate refundAmount > 0 before calling Razorpay
      if (refundAmount <= 0) {
        logger.warn({ orderId: order.orderId }, "Refund skipped — amount is 0 or negative");
      } else {
      try {
        // O9: Fetch Razorpay payment state before issuing refund
        const paymentId = order.payment?.razorpay?.paymentId;
        if (paymentId) {
          try {
            const rzpPayment = await razorpayClient().payments.fetch(paymentId) as { status?: string };
            if (rzpPayment.status !== "captured") {
              logger.warn({ orderId: order.orderId }, "Refund skipped — payment not captured");
            } else {
        const refundResponse = await razorpayClient().payments.refund(
          order.payment?.razorpay?.paymentId ?? "",
          {
            amount: refundAmount * 100,
            notes: { orderId: order.orderId, reason: reason ?? null },
          },
        );
        const refundResult = refundResponse as RefundResponse;

        order.cancellation = {
          ...order.cancellation,
          refundStatus: "initiated",
          refundId: refundResult.id,
          refundAmount,
        };
            }
          } catch (rzpError) {
            logger.error(rzpError, "Razorpay payment fetch failed");
          }
        }
      } catch (error) {
        logger.error(error, "Refund initiation failed");
        order.cancellation = {
          ...order.cancellation,
          refundStatus: "failed",
          refundError: error instanceof Error ? error.message : "Unknown error",
        };
      }
      }
    }

    await order.save();

    res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
      order,
    });

    (async () => {
      try {
        for (const item of order.items) {
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { stock: item.quantity },
          });
        }
      } catch (stockError) {
        logger.error(stockError, "Failed to restore stock");
      }
    })();

    sendEmail(order.shippingAddress?.email ?? "", "orderCancelled", {
      user: {
        name: order.shippingAddress?.fullName ?? "Customer",
        email: order.shippingAddress?.email ?? "",
      },
      order: {
        _id: order._id,
        orderId: order.orderId,
        createdAt: order.createdAt,
        pricing: order.pricing,
        cancellation: order.cancellation,
        shippingAddress: order.shippingAddress,
        pendingStatus: !!order.payment?.status,
      },
    }).catch((emailError) => {
      logger.error(emailError, "Failed to send cancellation email");
    });
  } catch (error) {
    logger.error(error, "Cancel Order Error");
    if (error instanceof CheckoutQuoteError) {
      res.status(error.status).json({ success: false, code: error.code, message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: "Failed to cancel order",           error: "Internal Server Error",
    });
  }
};

// 8. Verify Delivery OTP
export const verifyDeliveryOTP = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId, otp } = req.body as { orderId: string; otp: string };

    const order = await Order.findOne({ orderId });
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    if (!["shipped", "out_for_delivery"].includes(order.status)) {
      res
        .status(400)
        .json({ success: false, message: "Order cannot be marked as delivered" });
      return;
    }

    const storedHash =
      order.notes?.internal?.match(/Delivery OTP hash: ([a-f0-9]{64})/)?.[1];

    if (!storedHash || storedHash !== hashOtp(otp)) {
      res.status(400).json({ success: false, message: "Invalid OTP" });
      return;
    }

    order.status = "delivered";
    if (order.shipping) {
      order.shipping.deliveredAt = new Date();
    }
    if (order.payment?.method === "cod") {
      order.payment.status = "completed";
      order.payment.paidAt = new Date();
    }

    await order.save();

    res.status(200).json({
      success: true,
      message: "Order delivered successfully",
    });

    sendEmail(order.shippingAddress?.email ?? "", "orderDelivered", {
      user: {
        name: order.shippingAddress?.fullName ?? "Customer",
        email: order.shippingAddress?.email ?? "",
      },
      order: {
        _id: order._id,
        orderId: order.orderId,
        shipping: order.shipping,
        shippingAddress: order.shippingAddress,
        items: order.items,
        totalAmount: order.pricing?.total,
      },
    }).catch((emailError) => {
      logger.error(emailError, "Failed to send delivery confirmation email");
    });
  } catch (error) {
    logger.error(error, "Verify OTP Error");
    res.status(500).json({
      success: false,
      message: "Failed to verify OTP",           error: "Internal Server Error",
    });
  }
};

export const markToShipped = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.body as { orderId: string };
    const order = await Order.findOne({ orderId });
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    if (order.status !== "confirmed") {
      res
        .status(400)
        .json({ success: false, message: "Order cannot be marked as shipped" });
      return;
    }

    order.status = "shipped";
    await order.save();

    res.status(200).json({
      success: true,
      message: "Order marked as shipped successfully",
    });

    sendEmail(order.shippingAddress?.email ?? "", "orderShipped", {
      user: {
        name: order.shippingAddress?.fullName ?? "Customer",
        email: order.shippingAddress?.email ?? "",
      },
      order: { _id: order._id, orderId: order.orderId },
    }).catch((emailError) => {
      logger.error(emailError, "Failed to send shipping email");
    });
  } catch (error) {
    logger.error(error, "Mark to Shipped Error");
    res.status(500).json({
      success: false,
      message: "Failed to mark order as shipped",           error: "Internal Server Error",
    });
  }
};

export const sendDeliveryOTP = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.body as { orderId: string };
    const userId = req.user?._id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const filter: { orderId: string; userId?: string } = { orderId: String(orderId) };
    if (req.user?.role !== "admin" && req.user?.role !== "delivery") {
      filter.userId = userId;
    }

    const order = await Order.findOne(filter).lean();
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    // sendDeliveryOTP generates a fresh OTP so it works with our hashed storage
    const newOTP = generateOTP();

    try {
      // Update the stored hash (replaces old one — the old OTP is no longer valid)
      await Order.updateOne(
        { orderId },
        { $set: { "notes.internal": `Delivery OTP hash: ${hashOtp(newOTP)}` } },
      );

      sendEmail(order.shippingAddress?.email ?? "", "orderDeliveryOTP", {
        user: {
          name: order.shippingAddress?.fullName ?? "Customer",
          email: order.shippingAddress?.email ?? "",
        },
        order: { orderId: order.orderId, _id: order._id },
        otp: newOTP,
      });
    } catch (emailError) {
      logger.error(emailError, "Failed to send delivery OTP email");
    }

    res.status(200).json({
      success: true,
      message: "Delivery OTP sent successfully",
    });
  } catch (error) {
    logger.error(error, "Send Delivery OTP Error");
    res.status(500).json({
      success: false,
      message: "Failed to send delivery OTP",           error: "Internal Server Error",
    });
  }
};

export const getAllOrders = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const userId = req.user?._id;
  if (!userId) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  if (req.user?.role !== "admin") {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  const query: Record<string, unknown> = {};
  if (typeof req.body?.status === "string" && req.body.status) {
    query.status = req.body.status;
  }
  try {
    const orders = await Order.find(query)
      .sort({ createdAt: -1 }) // TODO: frontend OrderData uses createdAt, updatedAt for display
      .populate("items.productId", "name images slug")
      .populate("items.colorId", "name")
      .select("-payment.razorpay.signature")
      .lean();

    res.status(200).json({
      success: true,
      message: "Orders fetched successfully",
      data: orders,
    });
  } catch (error) {
    logger.error(error, "Get All Orders Error");
    res.status(500).json({
      success: false,
      message: "Failed to fetch orders",           error: "Internal Server Error",
    });
  }
};

// Webhook handler — note the route uses express.raw so req.body is a Buffer
export const handleWebhook = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      res.status(500).json({ error: "Webhook secret not configured" });
      return;
    }

    const signature = req.headers["x-razorpay-signature"] as string | undefined;
    const rawBody =
      typeof req.body === "string"
        ? req.body
        : Buffer.isBuffer(req.body)
          ? (req.body as Buffer).toString("utf8")
          : JSON.stringify(req.body);

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");

    if (!signature) {
      res.status(400).json({ error: "Missing signature" });
      return;
    }

    const sigVerified =
      /^[a-f0-9]{64}$/i.test(signature) &&
      crypto.timingSafeEqual(
        Buffer.from(expectedSignature, "hex"),
        Buffer.from(signature, "hex"),
      );
    if (!sigVerified) {
      res.status(400).json({ error: "Invalid signature" });
      return;
    }

    const eventPayload =
      typeof req.body === "string"
        ? JSON.parse(req.body)
        : Buffer.isBuffer(req.body)
          ? JSON.parse((req.body as Buffer).toString("utf8"))
          : req.body;
    const event = eventPayload?.event;
    const payload = eventPayload?.payload?.refund?.entity;

    if (
      (event === "refund.created" ||
        event === "refund.processed" ||
        event === "refund.failed") &&
      !payload?.id
    ) {
      res.status(400).json({ error: "Refund payload is missing an id" });
      return;
    }

    switch (event) {
      case "refund.created":
        await handleRefundCreated(payload);
        break;
      case "refund.processed":
        await handleRefundProcessed(payload);
        break;
      case "refund.failed":
        await handleRefundFailed(payload);
        break;
      case "payment.captured":
        await handlePaymentCaptured(eventPayload?.payload?.payment?.entity);
        break;
      case "order.paid":
        // order.paid has payload.order.entity (different structure) — log for audit
        logger.info({ event, orderId: eventPayload?.payload?.order?.entity?.id }, "order.paid webhook received");
        break;
      case "payment.failed":
        await handlePaymentFailed(eventPayload?.payload?.payment?.entity);
        break;
      default:
        logger.info({ event }, "Unhandled webhook event");
        break;
    }

    res.status(200).json({ status: "ok" });
  } catch (error) {
    logger.error(error, "Webhook Error");
    res.status(500).json({ error: "Webhook processing failed" });
  }
};

// ── Stuck payment recovery ─────────────────────────────────────────
// Scans all "pending" orders that have a Razorpay order ID, checks
// Razorpay's server for actual payment status, and auto-confirms any
// that were captured but our webhook/callback missed.

export const syncStuckPayments = async (_req: Request, res: Response): Promise<void> => {
  try {
    const orders = await Order.find({
      status: { $in: ["pending", "payment_failed"] },
      "payment.verified": { $ne: true },
      "payment.razorpay.orderId": { $type: "string", $ne: "" },
    }).select("orderId payment.razorpay.orderId").limit(100).lean();
    const report = { scanned: orders.length, fixed: 0, failed: 0, skipped: 0,
      errors: [] as string[], details: [] as Array<{ orderId: string; status: string }> };
    for (const order of orders) {
      const gatewayOrderId = order.payment?.razorpay?.orderId;
      if (!gatewayOrderId) continue;
      try {
        const status = await reconcileOrderPayment(gatewayOrderId);
        if (status === "confirmed") report.fixed++;
        else report.skipped++;
        report.details.push({ orderId: order.orderId, status });
      } catch {
        report.failed++;
        report.errors.push("Could not reconcile " + order.orderId);
      }
    }
    res.json({ success: true, message: "Payment reconciliation finished", data: report });
  } catch (error) {
    paymentError(res, error);
  }
};

export const cancelOrderByAdmin = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { orderId, reason, autoRto } = req.body as {
    orderId: string;
    reason?: string;
    /** If true, automatically attempt RTO if Shiprocket cancellation fails */
    autoRto?: boolean;
  };
  try {
    const order = await Order.findOne({ orderId });
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    if (order.checkoutIntentId) {
      const cancelled = await cancelCheckoutOrder(orderId, "admin", reason);
      res.status(200).json({ success: true, message: "Order cancelled successfully", data: cancelled });
      return;
    }

    // ── Step 1: Handle Shiprocket cancellation if order has been shipped ──
    let shiprocketAction: "cancelled" | "rto" | "none" | "failed" = "none";
    const shiprocketOrderId = order.shipping?.shiprocketOrderId;

    if (shiprocketOrderId) {
      try {
        const cancelResult = await shiprocketCancelOrRto([shiprocketOrderId]);

        if (cancelResult.cancelled) {
          logger.info({ orderId, shiprocketOrderId }, "Admin cancel: Shiprocket order cancelled successfully");
          shiprocketAction = "cancelled";
        } else if (cancelResult.needsRto && autoRto) {
          // Cancellation failed because shipment is in transit — attempt RTO
          logger.info({ orderId, shiprocketOrderId }, "Admin cancel: Shiprocket cancel failed, attempting RTO");
          const rtoResult = await shiprocketRequestRto(shiprocketOrderId);

          if (rtoResult.status_code === 1) {
            shiprocketAction = "rto";
            order.shipping = {
              ...order.shipping,
              rtoRequested: true,
              rtoOrderId: rtoResult.rto_order_id,
              rtoStatus: rtoResult.rto_status || "initiated",
            } as typeof order.shipping;
            logger.info({ orderId, rtoOrderId: rtoResult.rto_order_id }, "Admin cancel: RTO initiated");
          } else {
            logger.warn({ orderId, rtoResult }, "Admin cancel: RTO failed");
            shiprocketAction = "failed";
          }
        } else if (cancelResult.needsRto) {
          // Cancellation failed, RTO available but not auto — tell the admin
          res.status(409).json({
            success: false,
            message: "Shipment has already been picked up by the courier. Cannot cancel directly. Use the RTO endpoint to have the package returned.",
            data: {
              needsRto: true,
              shiprocketOrderId,
              shiprocketMessage: cancelResult.message,
            },
          });
          return;
        } else {
          logger.warn({ orderId, shiprocketOrderId, cancelResult }, "Admin cancel: Shiprocket cancellation failed");
          shiprocketAction = "failed";
        }
      } catch (srErr) {
        logger.error({ err: srErr, orderId }, "Admin cancel: Shiprocket error during cancellation");
        // Continue with local cancellation even if Shiprocket fails
      }
    }

    // ── Step 2: Handle refund if payment was made ──
    if (order.payment?.status !== "pending") {
      const refundAmount = order.pricing?.total ?? 0;

      if (refundAmount <= 0) {
        logger.warn({ orderId: order.orderId }, "Admin cancel: refund skipped — amount is 0");
      } else {
        try {
          const paymentId = order.payment?.razorpay?.paymentId;
          if (paymentId) {
            try {
              const rzpPayment = await razorpayClient().payments.fetch(paymentId) as { status?: string };
              if (rzpPayment.status !== "captured") {
                logger.warn({ orderId: order.orderId }, "Admin cancel: refund skipped — payment not captured");
              } else {
                const refundResponse = await razorpayClient().payments.refund(
                  paymentId,
                  {
                    amount: refundAmount * 100,
                    notes: { orderId: order.orderId, reason: reason ?? null },
                  },
                );
                const refundResult = refundResponse as RefundResponse;

                order.cancellation = {
                  ...(order.cancellation ?? {}),
                  refundStatus: "initiated",
                  refundId: refundResult.id,
                  refundAmount,
                };
              }
            } catch (rzpError) {
              logger.error(rzpError, "Razorpay payment fetch failed");
            }
          }
        } catch (error) {
          logger.error(error, "Refund initiation failed");
          order.cancellation = {
            ...(order.cancellation ?? {}),
            refundStatus: "failed",
            refundError: error instanceof Error ? error.message : "Unknown error",
          };
        }
      }
    }

    // ── Step 3: Restore stock ──
    try {
      for (const item of order.items) {
        await Product.findByIdAndUpdate(item.productId, {
          $inc: { stock: item.quantity },
        });
      }
    } catch (stockError) {
      logger.error(stockError, "Failed to restore stock during admin cancel");
    }

    // ── Step 4: Update local order status ──
    order.status = "cancelled";
    order.cancellation = {
      ...(order.cancellation ?? {}),
      reason,
      cancelledBy: "admin",
      cancelledAt: new Date(),
    };
    await order.save();

    const shiprocketMsg =
      shiprocketAction === "cancelled"
        ? " Shipment also cancelled on Shiprocket."
        : shiprocketAction === "rto"
          ? " RTO (Return to Origin) has been initiated on Shiprocket."
          : "";

    res.status(200).json({
      success: true,
      message: `Order cancelled successfully.${shiprocketMsg}`,
      data: {
        shiprocketAction,
        shiprocketOrderId: shiprocketAction !== "none" ? shiprocketOrderId : undefined,
      },
    });

    sendEmail(order.shippingAddress?.email ?? "", "orderCancelled", {
      user: {
        name: order.shippingAddress?.fullName ?? "Customer",
        email: order.shippingAddress?.email ?? "",
      },
      order: {
        _id: order._id,
        orderId: order.orderId,
        createdAt: order.createdAt,
        pricing: order.pricing,
        cancellation: order.cancellation,
        shippingAddress: order.shippingAddress,
        pendingStatus: !!order.payment?.status,
        adminReason: reason,
      },
    }).catch((emailError) => {
      logger.error(emailError, "Failed to send cancellation email");
    });
  } catch (error) {
    logger.error(error, "Cancel Order Error");
    if (error instanceof CheckoutQuoteError) {
      res.status(error.status).json({ success: false, code: error.code, message: error.message });
      return;
    }
    res.status(500).json({
      success: false,
      message: "Failed to cancel order", error: "Internal Server Error",
    });
  }
};
