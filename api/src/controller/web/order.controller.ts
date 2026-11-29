import type { Request, Response } from "express";
import Razorpay from "razorpay";
import crypto from "crypto";
import Order from "../../models/order.js";
import Product from "../../models/product.js";
import Cart from "../../models/cart.js";
import { sendEmail } from "../../lib/nodemailer.js";
import { hashOtp } from "../../lib/jwt.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { normalizeIndianPhone } from "../../lib/phone.js";
import { checkoutPhoneVerifiedAt } from "../../services/checkoutPhoneOtp.service.js";
import { checkoutPhoneOtpRequired } from "../../services/twoFactorOtp.service.js";
import { enqueue } from "../../lib/jobQueue.js";
import { getStorePickupPincode } from "../../lib/storeSettings.js";
import {
  validateAndPriceCart,
  CartValidationError,
} from "../../services/cartValidation.service.js";
import {
  checkServiceability,
  getPickupLocations,
  cancelOrderOrRto as shiprocketCancelOrRto,
  requestReturnOrder as shiprocketRequestRto,
} from "../../lib/shiprocket.js";
import { generateOTP, generatePackageId, type RefundResponse, type OrderItemInput } from "./order.helpers.js";
import {
  handleRefundCreated,
  handleRefundProcessed,
  handleRefundFailed,
  handlePaymentCaptured,
  handlePaymentFailed,
} from "./order.webhook.js";

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: env.RAZORPAY_KEY_ID ?? "",
  key_secret: env.RAZORPAY_KEY_SECRET ?? "",
});

const GUEST_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Guest checkout deliberately has no account session. The order is scoped to
 * an opaque token returned once at creation; only its SHA-256 hash is stored.
 */
const hashGuestToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");

const hashGuestContact = (email: string, phone: string): string =>
  crypto
    .createHash("sha256")
    .update(`${email.trim().toLowerCase()}:${phone}`)
    .digest("hex");

const createGuestAccessToken = () => {
  const token = crypto.randomBytes(32).toString("hex");
  return {
    token,
    hash: hashGuestToken(token),
    expiresAt: new Date(Date.now() + GUEST_TOKEN_TTL_MS),
  };
};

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

interface SanitizedShippingAddress {
  fullName: string;
  phone: string;
  email: string;
  area: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string;
  instructions: string;
  country: string;
}

const parseWeightKg = (raw: unknown): number => {
  if (typeof raw !== "string" && typeof raw !== "number") return 0.5;
  const cleaned = String(raw).trim().toLowerCase();
  const match = cleaned.match(/^([\d.]+)\s*(g|kg|grams?|gms?)?$/);
  if (!match) return 0.5;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return 0.5;
  return cleaned.includes("kg") ? value : value / 1000;
};

/** Normalize and validate before any pricing, inventory or payment work. */
const sanitizeShippingAddress = (
  raw: unknown,
): { value?: SanitizedShippingAddress; error?: string } => {
  if (!raw || typeof raw !== "object") {
    return { error: "Shipping address is required" };
  }
  const address = raw as Record<string, unknown>;
  const clean = (value: unknown): string =>
    typeof value === "string" ? value.trim() : "";

  const fullName = clean(address.fullName);
  if (fullName.length < 2 || fullName.length > 100) {
    return { error: "Please enter a valid full name" };
  }

  const phone = normalizeIndianPhone(address.phone);
  if (!phone) {
    return { error: "Please enter a valid 10-digit Indian phone number" };
  }

  const email = clean(address.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: "Please enter a valid email address for your receipt" };
  }

  const pincode = clean(address.pincode).replace(/\D/g, "");
  if (!/^\d{6}$/.test(pincode)) {
    return { error: "Please enter a valid 6-digit PIN code" };
  }

  const street = clean(address.street);
  const area = clean(address.area);
  const city = clean(address.city);
  const state = clean(address.state);
  if (street.length < 3 || street.length > 200) {
    return { error: "Please enter your house/flat and building" };
  }
  if (area.length < 2 || area.length > 120) {
    return { error: "Please enter a valid locality or area" };
  }
  if (city.length < 2 || city.length > 80) {
    return { error: "Please enter a valid city" };
  }
  if (state.length < 2 || state.length > 80) {
    return { error: "Please select a valid state" };
  }

  return {
    value: {
      fullName,
      phone,
      email,
      area,
      street,
      city,
      state,
      pincode,
      landmark: clean(address.landmark).slice(0, 200),
      instructions: clean(address.instructions).slice(0, 500),
      country: "India",
    },
  };
};

// 1. Create Order (from Cart or Direct Purchase)
export const createOrder = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      purchaseType,
      items,
      isPersonalizedName,
      shippingAddress,
      notes,
      isGift,
      giftMessage,
      giftWrap,
      isCodAdvance,
      idempotencyKey,
      phoneVerificationToken,
    } = req.body as {
      purchaseType: "cart" | "direct";
      items?: Array<{
        productId: string;
        quantity: number;
        colorId: string;
        variantId?: string;
      }>;
      isPersonalizedName?: string;
      shippingAddress: {
        fullName: string;
        phone: string;
        email: string;
        area: string;
        street: string;
        city: string;
        state: string;
        pincode: string;
      };
      billingAddress?: Record<string, unknown>;
      notes?: string;
      isGift?: boolean;
      giftMessage?: string;
      giftWrap?: boolean;
      isCodAdvance?: boolean;
      idempotencyKey?: string;
      phoneVerificationToken?: string;
    };

    const userId = req.user?._id;
    const isGuest = !userId;

    if (purchaseType !== "cart" && purchaseType !== "direct") {
      res.status(400).json({ success: false, message: "Invalid purchase type" });
      return;
    }

    // Server-side address validation. The client can prefill, but never decides
    // what gets stored or which totals are payable.
    const sanitizedAddress = sanitizeShippingAddress(shippingAddress);
    if (!sanitizedAddress.value) {
      res.status(400).json({
        success: false,
        message: sanitizedAddress.error ?? "Invalid shipping address",
      });
      return;
    }
    const safeShippingAddress = sanitizedAddress.value;

    const guestPhoneVerifiedAt = isGuest && checkoutPhoneOtpRequired
      ? checkoutPhoneVerifiedAt(phoneVerificationToken, safeShippingAddress.phone, idempotencyKey)
      : undefined;
    if (isGuest && checkoutPhoneOtpRequired && !guestPhoneVerifiedAt) {
      res.status(422).json({
        success: false,
        code: "PHONE_VERIFICATION_REQUIRED",
        message: "Verify your mobile number to continue to payment.",
      });
      return;
    }

    let validatedItems: Awaited<ReturnType<typeof validateAndPriceCart>>;

    if (isGuest) {
      // Guests have a local (Redux-persisted) cart, so the items must be sent
      // explicitly. Validate every line against the live catalogue.
      if (!items || items.length === 0) {
        res.status(400).json({ success: false, message: "At least one item is required" });
        return;
      }
      for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          res.status(400).json({ success: false, message: "Quantity must be at least 1" });
          return;
        }
      }
      validatedItems = await validateAndPriceCart(items);
    } else if (purchaseType === "cart") {
      const cart = await Cart.findOne({ user: userId }).lean();

      if (!cart || cart.items.length === 0) {
        res.status(400).json({ success: false, message: "Cart is empty" });
        return;
      }

      validatedItems = await validateAndPriceCart(
        cart.items.map((ci) => ({
          productId: String(ci.product),
          colorId: String(ci.color),

          quantity: ci.quantity,
        })),
      );
    } else {
      if (!items || items.length === 0) {
        res.status(400).json({ success: false, message: "At least one item is required" });
        return;
      }

      for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          res.status(400).json({ success: false, message: "Quantity must be at least 1" });
          return;
        }
      }

      validatedItems = await validateAndPriceCart(items);
    }

    const orderItems: OrderItemInput[] = validatedItems.map((vi) => ({
      productId: vi.productId,
      colorId: vi.colorId,
      name: vi.name,
      description: vi.description,
      quantity: vi.quantity,
      isPersonalized: vi.isPersonalized,
      personalizedName: vi.isPersonalized ? (isPersonalizedName ?? null) : null,
      priceAtPurchase: vi.priceAtPurchase,
      subtotal: vi.subtotal,
      addedFrom: purchaseType === "cart" ? "cart" : "direct",
      images: vi.images,
      sku: vi.sku,
      variantName: vi.variantName ?? null,
    }));
    const subtotal = validatedItems.reduce((sum, i) => sum + i.subtotal, 0);

    const discount = isCodAdvance
      ? 0
      : subtotal < env.AUTO_DISCOUNT_THRESHOLD
        ? 0
        : Math.round(subtotal * (env.AUTO_DISCOUNT_PERCENT / 100));

    // ── Shipping: always calculated server-side. Client estimates are display
    // only and must never decide the amount charged or delivery eligibility.
    let finalShippingCharge: number | undefined;
    let finalCourier: string | undefined;
    let finalEtd: string | undefined;
    let deliveryUnavailable = false;

    try {
      const deliveryPincode = safeShippingAddress.pincode;
      const productIds = [...new Set(validatedItems.map((vi) => vi.productId))];
      const products = await Product.find({ _id: { $in: productIds } })
        .select("weight")
        .lean();
      const weightMap = new Map<string, number>(
        products.map((p) => [String(p._id), parseWeightKg((p as { weight?: string }).weight)]),
      );
      let totalWeightKg = 0;
      for (const vi of validatedItems) {
        const weightKg = weightMap.get(vi.productId) ?? 0.5;
        totalWeightKg += weightKg * vi.quantity;
      }
      totalWeightKg = Math.max(totalWeightKg, 0.5);

      const locations = await getPickupLocations();
      const pickupData = (locations as { data?: { pickup_locations?: Array<{ pincode: string }> } })?.data;
      const pickupLocations = pickupData?.pickup_locations;
      const dbFallbackPincode = await getStorePickupPincode();
      const pickupPincode =
        pickupLocations && pickupLocations.length > 0
          ? pickupLocations[0]!.pincode
          : dbFallbackPincode;

      const serviceability = await checkServiceability(
        pickupPincode,
        deliveryPincode,
        totalWeightKg,
        false,
      );

      const serviceabilityData = (serviceability as { data?: { available_courier_companies?: Array<{ courier_name: string; rate: number; etd: string }> } })?.data;
      const couriers = serviceabilityData?.available_courier_companies;

      if (couriers && couriers.length > 0) {
        const cheapest = couriers.reduce(
          (min, c) => (c.rate < min.rate ? c : min),
          couriers[0]!,
        );
        finalShippingCharge = cheapest.rate;
        finalCourier = cheapest.courier_name;
        finalEtd = cheapest.etd;
      } else {
        // The carrier explicitly returned no serviceable courier for this PIN.
        // Do not accept an order we cannot deliver.
        deliveryUnavailable = true;
      }
    } catch (shiprocketError) {
      // Temporary carrier/config failure: use the published fallback fee rather
      // than blocking checkout. A later admin retry/reconciliation still applies.
      logger.warn(shiprocketError, "Shiprocket estimate unavailable, using default shipping fee");
    }

    if (deliveryUnavailable) {
      res.status(422).json({
        success: false,
        message: `Delivery is not available for PIN code ${safeShippingAddress.pincode}. Please try another address.`,
      });
      return;
    }

    const shipping = finalShippingCharge ?? env.DEFAULT_SHIPPING_FEE;
    const giftWrapCharges = giftWrap ? env.DEFAULT_GIFT_WRAP_FEE : 0;
    const total = subtotal - discount + shipping + giftWrapCharges;
    const codAdvance = isCodAdvance
      ? Math.max(env.COD_ADVANCE_MIN, Math.round(subtotal * (env.COD_ADVANCE_PERCENT / 100)))
      : 0;

    const guestContactHash = isGuest
      ? hashGuestContact(safeShippingAddress.email, safeShippingAddress.phone)
      : undefined;
    const orderScope = userId
      ? { userId }
      : { guestCheckout: true, guestContactHash };
    let orderHash: string | undefined;
    if (idempotencyKey) {
      const cartItemsString = JSON.stringify(orderItems.map(i => ({ product: String(i.productId), quantity: i.quantity })));
      orderHash = crypto.createHash("sha256").update(cartItemsString).digest("hex");

      // An idempotency key represents ONE specific checkout attempt.
      // If a non-terminal order with this key exists AND its payload hash matches,
      // the client is retrying the same network call → return the cached order.
      // If the hash differs, the client is reusing the key with different
      // business data → reject as a 409 (key collision bug, not a legit retry).
      const existingOrder = await Order.findOne({
        idempotencyKey,
        ...orderScope,
        status: { $in: ["pending", "payment_failed"] },
      })
        .select("idempotencyHash orderId pricing.total")
        .lean();
      if (existingOrder) {
        if (existingOrder.idempotencyHash && existingOrder.idempotencyHash !== orderHash) {
          res.status(409).json({
            success: false,
            message:
              "Idempotency key reused with a different cart. Generate a new key for each checkout attempt.",
          });
          return;
        }
        let retryGuestToken: string | undefined;
        if (isGuest) {
          const access = createGuestAccessToken();
          retryGuestToken = access.token;
          await Order.updateOne(
            { _id: existingOrder._id },
            {
              $set: {
                guestAccessTokenHash: access.hash,
                guestAccessTokenExpiresAt: access.expiresAt,
              },
            },
          );
        }
        res.status(200).json({
          success: true,
          message: "Order already created",
          order: {
            orderId: existingOrder.orderId,
            _id: existingOrder._id,
            total: existingOrder.pricing?.total,
            ...(retryGuestToken ? { guestToken: retryGuestToken } : {}),
          },
        });
        return;
      }

      // A terminal-status order (confirmed/shipped/delivered/cancelled) already
      // consumed this key. The client must generate a fresh UUID for any new
      // checkout attempt — rejecting stale-key reuse prevents accidental
      // deduplication of a legitimate repeat purchase.
      const terminalOrder = await Order.findOne({
        idempotencyKey,
        ...orderScope,
        status: { $nin: ["pending", "payment_failed"] },
      })
        .select("_id")
        .lean();
      if (terminalOrder) {
        res.status(409).json({
          success: false,
          message:
            "This checkout attempt has already completed. Start a new checkout to place another order.",
        });
        return;
      }
    }

    const guestAccess = isGuest ? createGuestAccessToken() : undefined;
    const order = new Order({
      ...(userId ? { userId } : {}),
      guestCheckout: isGuest,
      ...(guestPhoneVerifiedAt ? { guestPhoneVerifiedAt, guestPhoneAttemptId: idempotencyKey } : {}),
      ...(guestContactHash ? { guestContactHash } : {}),
      ...(guestAccess
        ? {
            guestAccessTokenHash: guestAccess.hash,
            guestAccessTokenExpiresAt: guestAccess.expiresAt,
          }
        : {}),
      purchaseType,
      idempotencyKey,
      idempotencyHash: orderHash,
      items: orderItems,
      pricing: {
        subtotal,
        advance: codAdvance,
        discount: { amount: discount, couponCode: null, couponId: null },
        shipping,
        total,
      },
      shippingAddress: safeShippingAddress,
      // Checkout collects one address; don't accept an unvalidated parallel copy.
      billingAddress: safeShippingAddress,
      notes: { customer: (notes || "").trim().slice(0, 500) },
      isGift: isGift || false,
      giftMessage: giftMessage || null,
      giftWrap: giftWrap || false,
      giftWrapCharges,
      status: "pending",
      payment: { status: "pending" },
      ...(finalCourier || finalEtd
        ? {
            shipping: {
              carrier: finalCourier || "",
              estimatedDelivery: finalEtd && !isNaN(Date.parse(finalEtd)) ? new Date(finalEtd) : undefined,
            },
          }
        : {}),
    });

    try {
      await order.save();
    } catch (error) {
      if (guestPhoneVerifiedAt && error instanceof Error && "code" in error && error.code === 11000 &&
          "keyPattern" in error && error.keyPattern && typeof error.keyPattern === "object" &&
          "guestPhoneAttemptId" in error.keyPattern) {
        res.status(409).json({
          success: false,
          message: "An order already exists for this checkout. Retry with the same order details.",
        });
        return;
      }
      throw error;
    }

    res.status(201).json({
      success: true,
      message: "Order created successfully",
      order: {
        orderId: order.orderId,
        _id: order._id,
        total: order.pricing?.total,
        shipping: order.pricing?.shipping,
        ...(guestAccess ? { guestToken: guestAccess.token } : {}),
      },
    });

    if (req.user) {
      const user = req.user;
      enqueue("update-profile", {
        userId: String(user._id),
        updates: (() => {
          const updates: Record<string, unknown> = {};
          if (!user.mobile) {
            updates.mobile = Number(safeShippingAddress.phone);
            updates.isMobileVerified = true;
          }
          if (!user.address) {
            updates.address = {
              pincode: Number(safeShippingAddress.pincode),
              state: safeShippingAddress.state,
              city: safeShippingAddress.city,
              street: safeShippingAddress.street,
              area: safeShippingAddress.area,
              instructions: "",
            };
          } else {
            if (!user.address.pincode)
              updates["address.pincode"] = Number(safeShippingAddress.pincode);
            if (!user.address.state) updates["address.state"] = safeShippingAddress.state;
            if (!user.address.city) updates["address.city"] = safeShippingAddress.city;
            if (!user.address.street) updates["address.street"] = safeShippingAddress.street;
            if (!user.address.area) updates["address.area"] = safeShippingAddress.area;
          }
          return updates;
        })(),
      });
    }
  } catch (error) {
    if (error instanceof CartValidationError) {
      res.status(409).json({
        success: false,
        message: error.message,
        recoverable: error.recoverable,
        errors: error.items,
        validItems: error.validItems,
      });
      return;
    }
    logger.error(error, "Create Order Error");
    res.status(500).json({
      success: false,
      message: "Failed to create order",           error: "Internal Server Error",
    });
  }
};

// 2. Create Razorpay Order
export const createRazorpayOrder = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId, isCodAdvance } = req.body as {
      orderId: string;
      isCodAdvance?: boolean;
    };
    const userId = req.user?._id;
    const order = userId
      ? await Order.findOne({ orderId, userId })
      : await findGuestOrder(req, orderId);

    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    if (order.status !== "pending") {
      res
        .status(400)
        .json({ success: false, message: "Order is not in pending state" });
      return;
    }

    const payableAmount = isCodAdvance
      ? (order.pricing?.advance ?? 0)
      : (order.pricing?.total ?? 0);

    if (order.payment?.razorpay?.orderId) {
      res.status(200).json({
        success: true,
        razorpayOrderId: order.payment.razorpay.orderId,
        amount: payableAmount,
        currency: "INR",
        keyId: env.RAZORPAY_KEY_ID,
      });
      return;
    }

    const options = {
      amount: Math.round(payableAmount * 100),
      currency: "INR",
      receipt: order.orderId,
      notes: {
        orderId: order.orderId,
        userId: userId ? String(userId) : "guest",
      },
    };

    if (isCodAdvance && order.payment) {
      order.payment.codAdvance = true;
    }

    const razorpayOrder = await razorpay.orders.create(options);
    if (order.payment) {
      if (!order.payment.razorpay) {
        order.payment.razorpay = { orderId: "" };
      }
      order.payment.razorpay.orderId = razorpayOrder.id;
    }
    await order.save();

    res.status(200).json({
      success: true,
      razorpayOrderId: razorpayOrder.id,
      amount: payableAmount,
      currency: "INR",
      keyId: env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    logger.error(error, "Create Razorpay Order Error");
    res.status(500).json({
      success: false,
      message: "Failed to create Razorpay order",           error: "Internal Server Error",
    });
  }
};

// 2.5 Retry Payment for failed orders
export const retryPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.params as { orderId: string };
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

    if (order.status !== "payment_failed" && order.status !== "pending") {
      res.status(400).json({
        success: false,
        message: `Order is in '${order.status}' state. Cannot retry payment.`,
      });
      return;
    }

    // Check if a prior Razorpay payment was actually captured but our callback didn't process it
    if (order.payment?.razorpay?.paymentId) {
      try {
        const existingPayment = await razorpay.payments.fetch(
          order.payment.razorpay.paymentId,
        ) as { status: string };
        if (existingPayment.status === "captured" || existingPayment.status === "authorized") {
          order.status = "confirmed";
          if (order.payment) {
            order.payment.status = "completed";
            order.payment.verified = true;
            order.payment.transactionId = order.payment.razorpay.paymentId;
            order.payment.paidAt = new Date();
          }
          await order.save();

          // Deduct stock (verifyPayment never completed, so stock wasn't deducted)
          await Promise.all(
            order.items.map((item) =>
              Product.findByIdAndUpdate(item.productId, {
                $inc: { stock: -item.quantity },
              }),
            ),
          );

          enqueue("send-email", {
            to: order.shippingAddress?.email ?? "",
            template: "orderConfirmed",
            data: {
              orderId: order.orderId,
              packageId: order.packageId,
              orderDate: new Date().toLocaleString(),
              customerName: order.shippingAddress?.fullName || "Customer",
              orderTotal: order.pricing?.total,
              subtotal: order.pricing?.subtotal,
              discount: order.pricing?.discount?.amount || 0,
              shipping: order.pricing?.shipping,
              total: order.pricing?.total,
              deliveryOTP: "...",
              contactEmail: env.MY_GMAIL,
              items: order.items,
              shippingAddress: order.shippingAddress,
              billingAddress: order.billingAddress || order.shippingAddress,
              paymentMethod: "Online Payment",
            },
          });

          res.status(200).json({
            success: true,
            alreadyPaid: true,
            message: "Payment already completed",
            orderId: order.orderId,
          });
          return;
        }
      } catch (rzpError) {
        logger.warn(rzpError, "Razorpay fetch failed for existing payment, continuing with retry");
      }
    }

    // Reset order status to pending and clear old razorpay order ID
    order.status = "pending";
    if (order.payment) {
      order.payment.status = "pending";
      if (order.payment.razorpay) {
        order.payment.razorpay.orderId = "";
      }
    }
    await order.save();

    // Create new Razorpay order
    const options = {
      amount: (order.pricing?.total ?? 0) * 100,
      currency: "INR",
      receipt: order.orderId,
      notes: {
        orderId: order.orderId,
        userId: userId.toString(),
      },
    };

    const razorpayOrder = await razorpay.orders.create(options);
    if (order.payment) {
      if (!order.payment.razorpay) {
        order.payment.razorpay = { orderId: "" };
      }
      order.payment.razorpay.orderId = razorpayOrder.id;
    }
    await order.save();

    res.status(200).json({
      success: true,
      razorpayOrderId: razorpayOrder.id,
      amount: order.pricing?.total,
      currency: "INR",
      keyId: env.RAZORPAY_KEY_ID,
      orderId: order.orderId,
    });
  } catch (error) {
    logger.error(error, "Retry Payment Error");
    res.status(500).json({
      success: false,
      message: "Failed to retry payment",
      error: "Internal Server Error",
    });
  }
};

// 3. Verify Payment (MOST CRITICAL)
export const verifyPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } =
      req.body as {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        orderId: string;
      };

    const userId = req.user?._id;
    const orderQuery = userId
      ? Order.findOne({ orderId, userId })
      : findGuestOrder(req, orderId);
    if (!orderQuery) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    const order = await orderQuery.populate("items.productId");
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    const generatedSignature = crypto
      .createHmac("sha256", env.RAZORPAY_KEY_SECRET ?? "")
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const sigVerified =
      /^[a-f0-9]{64}$/i.test(razorpay_signature) &&
      crypto.timingSafeEqual(
        Buffer.from(generatedSignature, "hex"),
        Buffer.from(razorpay_signature, "hex"),
      );
    if (!sigVerified) {
      res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
      return;
    }

    // Idempotent retry: a captured payment must never decrement stock or issue
    // a new package/OTP a second time. A different payment for an already-paid
    // order is rejected rather than treated as another successful checkout.
    if (order.payment?.verified) {
      if (order.payment.razorpay?.paymentId === razorpay_payment_id) {
        res.status(200).json({
          success: true,
          message: "Payment already verified",
          order: {
            orderId: order.orderId,
            status: order.status,
            deliveryOTP: null,
            packageId: order.packageId,
            alreadyVerified: true,
          },
        });
        return;
      }
      res.status(409).json({
        success: false,
        message: "This order has already been paid with a different payment",
      });
      return;
    }

    // O9: Before processing, verify the payment is actually captured on Razorpay
    let razorpayPaymentState: { status: string; order_id?: string | null; currency: string; amount: number | string };
    try {
      razorpayPaymentState = await razorpay.payments.fetch(
        razorpay_payment_id,
      );
    } catch {
      res.status(503).json({ success: false, message: "Payment confirmation is temporarily unavailable. Try again shortly." });
      return;
    }
    if (razorpayPaymentState.status !== "captured") {
      res.status(409).json({ success: false, message: "Payment capture is pending or unsuccessful." });
      return;
    }

    const razorpayOrderDetails = await razorpay.orders.fetch(razorpay_order_id);

    // P6: Verify the Razorpay order's notes.orderId matches our order
    const rzpNotes = (razorpayOrderDetails as { notes?: Record<string, string> }).notes;
    if (rzpNotes?.["orderId"] !== order.orderId) {
      res.status(400).json({ success: false, message: "Amount mismatch" });
      return;
    }

    // P3: Always validate amount — for COD-advance check against the advance, for full payment check total
    const expectedAmount = Math.round(order.payment?.codAdvance
      ? (order.pricing?.advance ?? 0) * 100
      : (order.pricing?.total ?? 0) * 100);

    if (razorpayPaymentState.order_id !== razorpay_order_id ||
        razorpayPaymentState.currency !== "INR" ||
        Number(razorpayPaymentState.amount) !== expectedAmount ||
        Number(razorpayOrderDetails.amount) !== expectedAmount) {
      res.status(400).json({ success: false, message: "Amount mismatch" });
      return;
    }

    order.status = "confirmed";
    if (order.payment) {
      order.payment.status = !order.payment.codAdvance
        ? "completed"
        : "cod-advance";
      order.payment.verified = true;
      if (!order.payment.razorpay) {
        order.payment.razorpay = {};
      }
      order.payment.razorpay.paymentId = razorpay_payment_id;
      order.payment.razorpay.signature = razorpay_signature;
      order.payment.transactionId = razorpay_payment_id;
      order.payment.paidAt = new Date();
    }

    const deliveryOTP = generateOTP();
    if (!order.notes) {
      order.notes = {};
    }
    // P18: Store OTP hash — not plaintext
    order.notes.internal = `Delivery OTP hash: ${hashOtp(deliveryOTP)}`;

    const packageId = generatePackageId();
    order.packageId = packageId;

    await order.save();

    const stockResults = await Promise.all(
      order.items.map((item) =>
        Product.findOneAndUpdate(
          { _id: item.productId, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, projection: { _id: 1 } },
        ),
      ),
    );

    const failedIndex = stockResults.findIndex((r) => !r);
    if (failedIndex !== -1) {
      const restorePromises = stockResults
        .slice(0, failedIndex)
        .map((_, i) =>
          Product.findByIdAndUpdate(order.items[i]!.productId, {
            $inc: { stock: order.items[i]!.quantity },
          }),
        );
      await Promise.all(restorePromises);

      // The payment was captured but stock disappeared first. Never leave this
      // order looking fulfilled, and flag the refund for operations.
      order.status = "cancelled";
      order.cancellation = {
        reason: "Stock unavailable after successful payment",
        cancelledBy: "system",
        cancelledAt: new Date(),
        refundStatus: "pending",
        refundAmount: order.pricing?.total,
      };
      if (order.payment) {
        order.payment.status = "completed";
      }
      await order.save();

      res.status(409).json({
        success: false,
        message: `Insufficient stock for item: ${order.items[failedIndex]!.name}. Your payment was captured; support will process a refund.`,
      });
      return;
    }

    if (order.purchaseType === "cart" && userId) {
      await Cart.findOneAndUpdate(
        { user: userId },
        { $set: { items: [] } },
      );
    }

    res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      order: {
        orderId: order.orderId,
        status: order.status,
        deliveryOTP,
        packageId,
      },
    });

    enqueue("send-email", {
      to: order.shippingAddress?.email ?? "",
      template: "orderConfirmed",
      data: {
        orderId: order.orderId,
        packageId,
        orderDate: new Date().toLocaleString(),
        customerName: order.shippingAddress?.fullName || "Customer",
        orderTotal: order.pricing?.total,
        subtotal: order.pricing?.subtotal,
        discount: order.pricing?.discount?.amount || 0,
        shipping: order.pricing?.shipping,
        total: order.pricing?.total,
        deliveryOTP,
        contactEmail: env.MY_GMAIL,
        items: order.items,
        shippingAddress: order.shippingAddress,
        billingAddress: order.billingAddress || order.shippingAddress,
        paymentMethod: "Online Payment",
      },
    });
  } catch (error) {
    logger.error(error, "Verify Payment Error");
    res.status(500).json({
      success: false,
      message: "Payment verification failed",           error: "Internal Server Error",
    });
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

// 7. Cancel Order
export const cancelOrder = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params;
    const { reason } = req.body as { reason?: string };
    if (!orderId) {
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
            const rzpPayment = await razorpay.payments.fetch(paymentId) as { status?: string };
            if (rzpPayment.status !== "captured") {
              logger.warn({ orderId: order.orderId }, "Refund skipped — payment not captured");
            } else {
        const refundResponse = await razorpay.payments.refund(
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

    if (order.status !== "shipped") {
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

export const confirmCODOrder = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { orderId } = req.body as { orderId: string };
    const userId = req.user?._id;
    const orderQuery = userId
      ? Order.findOne({ orderId, userId })
      : findGuestOrder(req, orderId);
    if (!orderQuery) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    const order = await orderQuery.populate("items.productId");
    if (!order) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    // O3: Stock validation before confirming COD order
    for (const item of order.items) {
      const product = item.productId as unknown as { _id: string; name: string; stock: number } | null;

      if (!product) {
        res.status(400).json({
          success: false,
          message: "Product in order not found",
        });
        return;
      }

      if (product.stock < item.quantity) {
        res.status(400).json({
          success: false,
          message: `Insufficient stock for "${product.name}". Available: ${product.stock}, requested: ${item.quantity}`,
        });
        return;
      }
    }

    if (!order.payment) {
      order.payment = {
        method: "cod",
        status: "pending",
        verified: false,
        codAdvance: false,
        codCharges: 0,
      };
    }
    order.payment.method = "cod";
    order.payment.status = "pending";
    order.payment.verified = true;
    order.status = "confirmed";

    order.statusHistory.push({
      status: "confirmed",
      timestamp: new Date(),
      note: "Order confirmed with Cash on Delivery",
      ...(userId ? { updatedBy: userId } : {}),
    });

    const deliveryOTP = generateOTP();
    if (!order.notes) {
      order.notes = {};
    }
    // P18: Store OTP hash — not plaintext
    order.notes.internal = `Delivery OTP hash: ${hashOtp(deliveryOTP)}`;
    const packageId = generatePackageId();
    order.packageId = packageId;

    await order.save();

    const stockResults = await Promise.all(
      order.items.map((item) =>
        Product.findOneAndUpdate(
          { _id: item.productId, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, projection: { _id: 1 } },
        ),
      ),
    );

    const failedIndex = stockResults.findIndex((r) => !r);
    if (failedIndex !== -1) {
      const restorePromises = stockResults
        .slice(0, failedIndex)
        .map((_, i) =>
          Product.findByIdAndUpdate(order.items[i]!.productId, {
            $inc: { stock: order.items[i]!.quantity },
          }),
        );
      await Promise.all(restorePromises);

      res.status(409).json({
        success: false,
        message: `Insufficient stock for item: ${order.items[failedIndex]!.name}`,
      });
      return;
    }

    if (order.purchaseType === "cart" && userId) {
      await Cart.findOneAndUpdate(
        { user: userId },
        { $set: { items: [] } },
      );
    }

    res.status(200).json({
      success: true,
      message: "COD order confirmed successfully",
      order: {
        orderId: order.orderId,
        status: order.status,
        deliveryOTP,
        packageId,
      },
    });

    enqueue("send-email", {
      to: order.shippingAddress?.email ?? "",
      template: "orderConfirmed",
      data: {
        orderId: order.orderId,
        packageId,
        orderDate: new Date().toLocaleString(),
        customerName: order.shippingAddress?.fullName || "Customer",
        orderTotal: order.pricing?.total,
        subtotal: order.pricing?.subtotal,
        discount: order.pricing?.discount?.amount || 0,
        shipping: order.pricing?.shipping,
        total: order.pricing?.total,
        deliveryOTP,
        contactEmail: env.MY_GMAIL,
        items: order.items,
        shippingAddress: order.shippingAddress,
        billingAddress: order.billingAddress || order.shippingAddress,
        paymentMethod: "Cash on Delivery (COD)",
      },
    });
  } catch (error) {
    logger.error(error, "COD Order Confirmation Error");
    res.status(500).json({
      success: false,
      message: "Failed to confirm COD order",           error: "Internal Server Error",
    });
  }
};

// ── Stuck payment recovery ─────────────────────────────────────────
// Scans all "pending" orders that have a Razorpay order ID, checks
// Razorpay's server for actual payment status, and auto-confirms any
// that were captured but our webhook/callback missed.

export const syncStuckPayments = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    // Find all orders stuck in "pending" with a Razorpay order ID
    const stuckOrders = await Order.find({
      status: "pending",
      "payment.razorpay.orderId": { $exists: true, $ne: "" },
    })
      .select("orderId payment.razorpay status pricing.total createdAt")
      .lean();

    const report = {
      scanned: stuckOrders.length,
      fixed: 0,
      failed: 0,
      skipped: 0,
      errors: [] as string[],
      details: [] as Array<{ orderId: string; status: string; paymentId?: string }>,
    };

    for (const order of stuckOrders) {
      const razorpayOrderId = order.payment?.razorpay?.orderId;
      if (!razorpayOrderId) {
        report.skipped++;
        continue;
      }

      try {
        // Fetch all payments for this Razorpay order
        const response = await razorpay.orders.fetchPayments(
          razorpayOrderId,
        ) as { items?: Array<{ id: string; status: string; amount: number }> };

        const payments = response?.items || [];
        const capturedPayment = payments.find(
          (p) => p.status === "captured",
        );

        if (!capturedPayment) {
          report.skipped++;
          report.details.push({
            orderId: order.orderId,
            status: "no_captured_payment",
          });
          continue;
        }

        // Update order to confirmed
        await Order.updateOne(
          { _id: order._id },
          {
            $set: {
              status: "confirmed",
              "payment.status": "completed",
              "payment.verified": true,
              "payment.method": "razorpay",
              "payment.razorpay.paymentId": capturedPayment.id,
              "payment.transactionId": capturedPayment.id,
              "payment.paidAt": new Date(),
              packageId: generatePackageId(),
            },
          },
        );

        // Deduct stock (was never deducted since the webhook/callback failed)
        const fullOrder = await Order.findOne({ _id: order._id }).select("items").lean();
        if (fullOrder?.items) {
          await Promise.all(
            fullOrder.items.map((item) =>
              Product.findByIdAndUpdate(item.productId, {
                $inc: { stock: -item.quantity },
              }),
            ),
          );
        }

        report.fixed++;
        report.details.push({
          orderId: order.orderId,
          status: "confirmed",
          paymentId: capturedPayment.id,
        });

        logger.info(
          { orderId: order.orderId, razorpayPaymentId: capturedPayment.id },
          "Stuck payment recovered via sync endpoint",
        );
      } catch (err) {
        report.failed++;
        const msg = err instanceof Error ? err.message : "Unknown error";
        report.errors.push(`Order ${order.orderId}: ${msg}`);
        logger.error({ err, orderId: order.orderId }, "syncStuckPayments: failed to process order");
      }
    }

    res.status(200).json({
      success: true,
      message: `Scanned ${report.scanned} stuck orders, fixed ${report.fixed}`,
      data: report,
    });
  } catch (error) {
    logger.error(error, "syncStuckPayments error");
    res.status(500).json({
      success: false,
      message: "Failed to sync stuck payments",
      error: "Internal Server Error",
    });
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
              const rzpPayment = await razorpay.payments.fetch(paymentId) as { status?: string };
              if (rzpPayment.status !== "captured") {
                logger.warn({ orderId: order.orderId }, "Admin cancel: refund skipped — payment not captured");
              } else {
                const refundResponse = await razorpay.payments.refund(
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
    res.status(500).json({
      success: false,
      message: "Failed to cancel order", error: "Internal Server Error",
    });
  }
};
