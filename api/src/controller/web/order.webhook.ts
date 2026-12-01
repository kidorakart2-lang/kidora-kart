import Order from "../../models/order.js";
import { sendEmail } from "../../lib/nodemailer.js";
import { logger } from "../../lib/logger.js";
import { payablePaise, settleCapturedPayment } from "../../services/orderPayment.service.js";
import type { GatewayPayment } from "../../lib/razorpayGateway.js";

export async function handleRefundProcessed(refundData: { id: string; amount?: number }): Promise<void> {
  const order = await Order.findOne({ "cancellation.refundId": refundData.id });
  if (order && order.cancellation && order.cancellation.refundStatus !== "completed") {
    const totalPaise = payablePaise(order);
    const isPartial =
      typeof refundData.amount === "number" &&
      refundData.amount > 0 &&
      refundData.amount < totalPaise;

    order.cancellation.refundStatus = "completed";
    order.cancellation.refundedAt = new Date();
    if (typeof refundData.amount === "number") {
      order.cancellation.refundAmount = refundData.amount / 100;
    }
    if (isPartial) {
      // Keep the order active; only the payment reflects the partial reversal.
      if (order.payment) order.payment.status = "partially_refunded";
    } else {
      order.status = "refunded";
      if (order.payment) order.payment.status = "refunded";
    }
    await order.save();
    sendEmail(order.shippingAddress?.email ?? "", "refundProcessed", {
      user: { name: order.shippingAddress?.fullName ?? "Customer", email: order.shippingAddress?.email ?? "" },
      order: { _id: order._id, orderId: order.orderId, createdAt: order.createdAt, pricing: order.pricing, cancellation: order.cancellation, shippingAddress: order.shippingAddress, pendingStatus: !!order.payment?.status },
    }).catch((err) => logger.error(err, "Failed to send refund processed email"));
  }
}

export async function handleRefundFailed(refundData: { id: string; error_description?: string }): Promise<void> {
  const order = await Order.findOne({ "cancellation.refundId": refundData.id });
  if (
    order &&
    order.cancellation &&
    order.cancellation.refundStatus !== "failed" &&
    order.cancellation.refundStatus !== "completed"
  ) {
    order.cancellation.refundStatus = "failed";
    order.cancellation.refundError = refundData.error_description;
    await order.save();
  }
}

export async function handlePaymentCaptured(payment: Partial<GatewayPayment> | null | undefined): Promise<void> {
  if (!payment?.order_id) return;
  const result = await settleCapturedPayment(payment);
  if (result.status === "mismatch") logger.warn("Ignored a capture that did not match an order");
}

export async function handlePaymentFailed(payment: { order_id?: string } | null): Promise<void> {
  if (!payment?.order_id) return;
  await Order.updateOne({
    "payment.razorpay.orderId": payment.order_id,
    status: "pending", "payment.verified": { $ne: true },
  }, {
    $set: { status: "payment_failed", "payment.status": "failed" },
    $push: { statusHistory: { status: "payment_failed", timestamp: new Date() } },
  });
}

export async function handleRefundCreated(refundData: { id: string; amount?: number }): Promise<void> {
  const order = await Order.findOne({ "cancellation.refundId": refundData.id });
  if (
    order &&
    order.cancellation &&
    order.cancellation.refundStatus !== "initiated" &&
    order.cancellation.refundStatus !== "completed" &&
    order.cancellation.refundStatus !== "failed"
  ) {
    order.cancellation.refundStatus = "initiated";
    if (typeof refundData.amount === "number") {
      order.cancellation.refundAmount = refundData.amount / 100;
    }
    await order.save();
    sendEmail(order.shippingAddress?.email ?? "", "orderCancelled", {
      user: { name: order.shippingAddress?.fullName ?? "Customer", email: order.shippingAddress?.email ?? "" },
      order: { _id: order._id, orderId: order.orderId, createdAt: order.createdAt, pricing: order.pricing, cancellation: order.cancellation, shippingAddress: order.shippingAddress, pendingStatus: true, paymentRefundStatus: order.cancellation.refundStatus },
    }).catch((emailError) => logger.error(emailError, "Failed to send cancellation email"));
  }
}
