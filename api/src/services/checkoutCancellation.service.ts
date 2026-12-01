import mongoose from "mongoose";
import Order from "../models/order.js";
import Product from "../models/product.js";
import { COMMERCE_POLICY, paiseToRupees } from "../config/commercePolicy.js";
import { CheckoutQuoteError } from "./checkoutQuote.service.js";
import { initiateCheckoutRefund, payablePaise } from "./orderPayment.service.js";

/** Only checkout-intent orders use this lifecycle. Older orders retain their
 * historical cancellation flow until their stock/payment state is migrated. */
export async function cancelCheckoutOrder(
  orderId: string,
  cancelledBy: "customer" | "admin",
  reason?: string,
  userId?: string,
) {
  const cancelled = await mongoose.connection.transaction(async (session) => {
    const order = await Order.findOne({
      orderId, checkoutIntentId: { $exists: true }, ...(userId ? { userId } : {}),
    }).session(session);
    if (!order) throw new CheckoutQuoteError("ORDER_NOT_FOUND", "Order not found.", 404);
    if (!["pending", "payment_failed", "confirmed", "processing"].includes(order.status)) {
      throw new CheckoutQuoteError("ORDER_NOT_CANCELLABLE", "This order can no longer be cancelled.", 409);
    }
    if (cancelledBy === "customer") {
      if (!["pending", "payment_failed", "confirmed"].includes(order.status) ||
          (order.status === "confirmed" &&
            Date.now() - new Date(order.createdAt).getTime() > COMMERCE_POLICY.customerCancellationWindowMs)) {
        throw new CheckoutQuoteError("ORDER_NOT_CANCELLABLE", "This order can no longer be cancelled online.", 409);
      }
    }
    const paid = order.payment?.verified === true;
    const refundAmount = paid ? paiseToRupees(payablePaise(order)) : 0;
    order.status = "cancelled";
    order.cancellation = {
      reason, cancelledBy, cancelledAt: new Date(),
      ...(paid ? { refundStatus: "pending" as const, refundAmount } : {}),
    };
    if (order.promotion?.promotionId) order.set("promotion.state", "released");
    await order.save({ session });

    // New checkout stock is deducted only when a captured payment settles.
    if (paid) {
      const quantities = new Map<string, number>();
      for (const item of order.items) {
        const id = String(item.productId);
        quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
      }
      for (const [id, quantity] of quantities) {
        await Product.updateOne({ _id: id }, { $inc: { stock: quantity } }, { session });
      }
    }
    return { paid };
  });

  if (cancelled.paid) await initiateCheckoutRefund(orderId);
  return Order.findOne({ orderId, ...(userId ? { userId } : {}) });
}
