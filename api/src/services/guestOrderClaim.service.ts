import Order from "../models/order.js";
import { normalizeIndianPhone } from "../lib/phone.js";
import { logger } from "../lib/logger.js";

/**
 * Attach earlier guest orders to an account once the customer proves control
 * of the mobile number they checked out with. Only guest orders with no owner
 * are claimed, so one account can never take over another account's history.
 */
export async function claimGuestOrdersForPhone(
  userId: string,
  rawPhone: string | number | null | undefined,
): Promise<number> {
  const phone = normalizeIndianPhone(rawPhone);
  if (!phone) return 0;

  try {
    const result = await Order.updateMany(
      {
        guestCheckout: true,
        userId: null,
        "shippingAddress.phone": phone,
      },
      { $set: { userId } },
    );
    if (result.modifiedCount > 0) {
      logger.info(
        { userId, orders: result.modifiedCount },
        "Linked guest orders to a verified account",
      );
    }
    return result.modifiedCount;
  } catch (error) {
    logger.error({ err: error, userId }, "Failed to link guest orders");
    return 0;
  }
}
