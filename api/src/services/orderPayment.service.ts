import mongoose, { type HydratedDocument } from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import Order, { type IOrder } from "../models/order.js";
import Product from "../models/product.js";
import Cart from "../models/cart.js";
import { COMMERCE_POLICY, paiseToRupees, rupeesToPaise } from "../config/commercePolicy.js";
import { env } from "../config/env.js";
import { razorpayRequest, type GatewayOrder, type GatewayPayment } from "../lib/razorpayGateway.js";
import { generateOTP, generatePackageId } from "../controller/web/order.helpers.js";
import { hashOtp } from "../lib/jwt.js";
import { enqueue } from "../lib/jobQueue.js";
import { CheckoutQuoteError } from "./checkoutQuote.service.js";
import { logger } from "../lib/logger.js";

type OrderDocument = HydratedDocument<IOrder>;

export const isCodAdvanceOrder = (order: IOrder) => Boolean(
  order.payment?.codAdvance || order.payment?.collectionMethod === "cod" ||
    (!order.checkoutIntentId && !order.payment?.verified && (order.pricing?.advance ?? 0) > 0),
);

export function payablePaise(order: IOrder) {
  if (order.checkoutIntentId && Number.isSafeInteger(order.pricing?.dueNowPaise)) return order.pricing!.dueNowPaise!;
  return rupeesToPaise(isCodAdvanceOrder(order) ? order.pricing?.advance : order.pricing?.total);
}

/** Claim one automatic refund attempt for a cancelled checkout order. An ambiguous
 * gateway response stays visible for staff reconciliation instead of retrying a
 * second charge reversal. */
export async function initiateCheckoutRefund(orderId: string) {
  const claimed = await Order.findOneAndUpdate({
    orderId, checkoutIntentId: { $exists: true }, status: "cancelled",
    "payment.verified": true, "cancellation.refundStatus": "pending",
    "cancellation.refundRequestAt": null,
  }, { $set: { "cancellation.refundRequestAt": new Date() } }, { new: true });
  if (!claimed) return;

  try {
    const paymentId = claimed.payment?.razorpay?.paymentId;
    const amount = payablePaise(claimed);
    if (!paymentId || !Number.isSafeInteger(amount) || amount <= 0) throw new Error("Missing captured payment");
    const payment = await razorpayRequest<GatewayPayment>(`/payments/${encodeURIComponent(paymentId)}`);
    if (payment.id !== paymentId || payment.status !== "captured" ||
        payment.currency !== COMMERCE_POLICY.currency || payment.amount !== amount) {
      throw new Error("Captured payment does not match the checkout amount");
    }
    const refund = await razorpayRequest<{ id: string }>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
      amount, notes: { orderId: claimed.orderId },
      receipt: claimed.orderId,
    }, { "X-Refund-Idempotency": createHash("sha256").update(claimed.orderId).digest("hex") });
    if (!refund.id) throw new Error("Gateway did not return a refund ID");
    await Order.updateOne({ _id: claimed._id, status: "cancelled", "cancellation.refundStatus": "pending" }, {
      $set: { "cancellation.refundId": refund.id, "cancellation.refundAmount": paiseToRupees(amount),
        "cancellation.refundStatus": "initiated" },
    });
  } catch (error) {
    logger.error({ orderId, reason: error instanceof Error ? error.message : "Unknown gateway error" },
      "Checkout refund requires reconciliation");
    await Order.updateOne({ _id: claimed._id, "cancellation.refundStatus": "pending" }, {
      $set: { "cancellation.refundStatus": "failed",
        "cancellation.refundError": "Refund request needs gateway reconciliation" },
    });
  }
}

const payableStatuses = ["pending", "payment_failed"] as const;
const canPay = (status: string | null | undefined) => status === "pending" || status === "payment_failed";
const paymentPending = () => new CheckoutQuoteError("PAYMENT_PENDING", "Your payment is being checked. Try again shortly.", 409);

export async function prepareOrderPayment(order: OrderDocument, reconcile = false) {
  const amountPaise = payablePaise(order);
  const reply = (razorpayOrderId: string) => ({
    razorpayOrderId, amountPaise, amount: paiseToRupees(amountPaise),
    currency: COMMERCE_POLICY.currency, keyId: env.RAZORPAY_KEY_ID, alreadyPaid: false,
  });
  if (order.payment?.verified && !["cancelled", "refunded"].includes(order.status ?? "")) {
    return { ...reply(order.payment.razorpay?.orderId ?? ""), alreadyPaid: true };
  }
  if (!canPay(order.status)) throw new CheckoutQuoteError("ORDER_NOT_PAYABLE", "This order is no longer payable.", 409);

  const linked = order.payment?.razorpay?.orderId;
  if (linked && reconcile) {
    const found = await reconcileOrderPayment(linked);
    if (found === "confirmed") return { ...reply(linked), alreadyPaid: true };
    if (found === "refund_pending") throw new CheckoutQuoteError("REFUND_PENDING", "Payment was received and a refund is pending.", 409);
    if (found === "processing" || found === "mismatch") throw paymentPending();
  }
  if (order.promotion?.state === "reserved" && order.promotion.reservedUntil && order.promotion.reservedUntil <= new Date()) {
    throw new CheckoutQuoteError("PROMO_RESERVATION_EXPIRED", "The promotion reservation expired. Review your cart to place a new order.", 409);
  }
  if (linked) return reply(linked);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < COMMERCE_POLICY.minGatewayAmountPaise) {
    throw new CheckoutQuoteError("MINIMUM_PAYABLE", "This order total is below the minimum payable amount.");
  }
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new CheckoutQuoteError("PAYMENT_UNAVAILABLE", "Payments are temporarily unavailable. Your order attempt is saved.", 503);
  }

  const lease = randomUUID();
  const now = new Date();
  const claimed = await Order.findOneAndUpdate({
    _id: order._id, status: { $in: payableStatuses },
    "payment.verified": { $ne: true }, "payment.razorpay.orderId": { $in: [null, ""] },
    $or: [{ "payment.gatewayLeaseExpiresAt": null }, { "payment.gatewayLeaseExpiresAt": { $lte: now } }],
  }, { $set: { "payment.gatewayLease": lease,
    "payment.gatewayLeaseExpiresAt": new Date(now.getTime() + COMMERCE_POLICY.gatewayRequestLeaseMs) } });
  if (!claimed) {
    const current = await Order.findById(order._id).select("payment.razorpay.orderId status").lean();
    if (current?.payment?.razorpay?.orderId && canPay(current.status)) return reply(current.payment.razorpay.orderId);
    throw paymentPending();
  }

  try {
    const receipt = order.orderId;
    const query = new URLSearchParams({ receipt, count: "10" });
    const previous = await razorpayRequest<{ items: GatewayOrder[] }>(`/orders?${query}`);
    const matching = previous.items.find((candidate) => candidate.receipt === receipt &&
      candidate.amount === amountPaise && candidate.currency === COMMERCE_POLICY.currency);
    const gateway = matching ?? await razorpayRequest<GatewayOrder>("/orders", {
      amount: amountPaise, currency: COMMERCE_POLICY.currency, receipt,
      notes: { orderId: order.orderId },
    });
    if (!gateway.id || gateway.amount !== amountPaise || gateway.currency !== COMMERCE_POLICY.currency) throw new Error("Unexpected Razorpay order response");
    const saved = await Order.updateOne({ _id: order._id, "payment.gatewayLease": lease }, {
      $set: { "payment.razorpay.orderId": gateway.id, "payment.codAdvance": isCodAdvanceOrder(order) },
      $unset: { "payment.gatewayLease": 1, "payment.gatewayLeaseExpiresAt": 1 },
    });
    if (!saved.modifiedCount) throw paymentPending();
    return reply(gateway.id);
  } catch {
    // Keep the short lease after an ambiguous response. The next attempt first looks up the same receipt.
    throw new CheckoutQuoteError("PAYMENT_UNAVAILABLE", "Payment could not be started. Your order attempt is saved.", 503);
  }
}

export async function reconcileOrderPayment(gatewayOrderId: string) {
  const { items } = await razorpayRequest<{ items: GatewayPayment[] }>(`/orders/${encodeURIComponent(gatewayOrderId)}/payments`);
  const captured = items.find((payment) => payment.status === "captured");
  if (captured) return (await settleCapturedPayment(captured)).status;
  return items.some((payment) => payment.status === "authorized") ? "processing" : "unpaid";
}

export async function settleCapturedPayment(payment: Partial<GatewayPayment>, expectedOrderId?: string) {
  if (payment.status !== "captured" || payment.currency !== COMMERCE_POLICY.currency ||
      !payment.id || !payment.order_id || !Number.isSafeInteger(payment.amount) || (payment.amount ?? 0) <= 0) {
    return { status: "mismatch" as const };
  }
  const settled = await mongoose.connection.transaction(async (session) => {
    const order = await Order.findOne({
      ...(expectedOrderId ? { orderId: expectedOrderId } : {}), "payment.razorpay.orderId": payment.order_id,
    }).session(session);
    if (!order || payablePaise(order) !== payment.amount) return { status: "mismatch" as const };
    if (order.payment?.verified) {
      if (order.payment.razorpay?.paymentId !== payment.id) return { status: "mismatch" as const };
      return { status: ["cancelled", "refunded"].includes(order.status ?? "") ? "refund_pending" as const : "confirmed" as const, order };
    }
    if (!canPay(order.status) && order.status !== "cancelled") return { status: "mismatch" as const };

    const totals = new Map<string, number>();
    for (const item of order.items) {
      const id = String(item.productId);
      totals.set(id, (totals.get(id) ?? 0) + item.quantity);
    }
    let cancelReason = order.status === "cancelled" ? "Payment was captured after cancellation" : "";
    if (order.promotion?.state === "reserved" && order.promotion.reservedUntil && order.promotion.reservedUntil <= new Date()) {
      cancelReason ||= "Payment was captured after the promotion reservation expired";
    }
    if (!cancelReason) {
      const available = await Product.find({ _id: { $in: [...totals.keys()] }, deletedAt: null, status: "active" })
        .select("stock").session(session).lean();
      const stock = new Map(available.map((product) => [String(product._id), product.stock]));
      if ([...totals].some(([id, count]) => (stock.get(id) ?? 0) < count)) {
        cancelReason = "Stock unavailable after payment capture";
      } else {
        for (const [id, count] of totals) {
          await Product.updateOne({ _id: id }, { $inc: { stock: -count } }, { session });
        }
      }
    }

    const cod = isCodAdvanceOrder(order);
    const paidAt = new Date();
    order.set({
      status: cancelReason ? "cancelled" : "confirmed",
      "payment.status": cod && (order.pricing?.dueOnDeliveryPaise ?? 0) > 0 ? "cod-advance" : "completed",
      "payment.method": order.checkoutIntentId && cod ? "cod" : "razorpay",
      "payment.codAdvance": cod,
      "payment.verified": true,
      "payment.razorpay.paymentId": payment.id,
      "payment.transactionId": payment.id,
      "payment.paidAt": paidAt,
      ...(order.promotion?.promotionId ? { "promotion.state": cancelReason ? "released" : "redeemed" } : {}),
    });
    if (cancelReason) {
      order.set({ cancellation: {
        reason: cancelReason, cancelledBy: "system", cancelledAt: paidAt,
        refundStatus: "pending", refundAmount: paiseToRupees(payment.amount!),
      } });
      await order.save({ session });
      return { status: "refund_pending" as const, order, changed: true };
    }

    const deliveryOTP = order.shipping?.manual ? null : generateOTP();
    if (deliveryOTP) order.set("notes.internal", `Delivery OTP hash: ${hashOtp(deliveryOTP)}`);
    order.packageId = generatePackageId();
    await order.save({ session });
    if (order.purchaseType === "cart" && order.userId && order.deductAccountCart !== false) {
      const cart = await Cart.findOne({ user: order.userId }).session(session);
      if (cart) {
        const quantities = new Map<string, number>();
        const key = (product: unknown, color: unknown) => `${String(product)}:${String(color)}`;
        for (const item of order.items) {
          const id = key(item.productId, item.colorId);
          quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
        }
        for (const line of cart.items) {
          const id = key(line.product, line.color);
          const removing = Math.min(quantities.get(id) ?? 0, line.quantity);
          line.quantity -= removing;
          quantities.set(id, (quantities.get(id) ?? 0) - removing);
        }
        cart.items = cart.items.filter((line) => line.quantity > 0) as typeof cart.items;
        await cart.save({ session });
      }
    }
    return { status: "confirmed" as const, order, changed: true, deliveryOTP };
  });

  if (settled.status === "confirmed" && settled.changed && settled.order.shippingAddress?.email) {
    const { order, deliveryOTP } = settled;
    const cod = isCodAdvanceOrder(order);
    enqueue("send-email", {
      to: order.shippingAddress?.email ?? "", template: "orderConfirmed",
      data: {
        orderId: order.orderId, packageId: order.packageId, orderDate: new Date().toLocaleString("en-IN"),
        customerName: order.shippingAddress?.fullName ?? "Customer", orderTotal: order.pricing?.total,
        subtotal: order.pricing?.subtotal, discount: order.pricing?.discount?.amount ?? 0,
        shipping: order.pricing?.shipping, total: order.pricing?.total, deliveryOTP,
        amountPaid: paiseToRupees(payablePaise(order)), dueOnDelivery: cod ? order.pricing?.total! - paiseToRupees(payablePaise(order)) : 0,
        contactEmail: env.SUPPORT_EMAIL, items: order.items, shippingAddress: order.shippingAddress,
        billingAddress: order.billingAddress ?? order.shippingAddress, paymentMethod: cod ? "Cash on delivery" : "Online payment",
      },
    });
  }
  if (settled.status === "refund_pending" && settled.order.checkoutIntentId) {
    await initiateCheckoutRefund(settled.order.orderId);
  }
  return settled;
}
