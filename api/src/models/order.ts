import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import crypto from "crypto";

const orderSchema = new Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      default: function () {
        return `ORD-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      },
    },
    idempotencyKey: { type: String, sparse: true },
    idempotencyHash: { type: String },
    /** Server-owned quote that produced this order, when one was used. */
    quoteId: { type: String, index: true, sparse: true },
    checkoutIntentId: { type: String, unique: true, sparse: true },
    deductAccountCart: Boolean,
    userId: {
      type: Schema.Types.ObjectId,
      ref: "users",
      // Guest orders have no account. They are scoped to a one-time
      // guest access token instead of a user session.
      required: false,
      default: null,
      index: true,
    },
    guestCheckout: {
      type: Boolean,
      default: false,
      index: true,
    },
    guestPhoneVerifiedAt: Date,
    guestClaimedAt: Date,
    // An OTP proof can authorize only one order for its checkout attempt.
    guestPhoneAttemptId: { type: String, unique: true, sparse: true, select: false },
    guestAccessTokenHash: {
      type: String,
      select: false,
      index: true,
      sparse: true,
    },
    // Binds idempotent guest retries to the same contact details, so a
    // guessed checkout key cannot rotate another guest's access token.
    guestContactHash: {
      type: String,
      select: false,
      index: true,
      sparse: true,
    },
    guestAccessTokenExpiresAt: {
      type: Date,
      select: false,
    },
    purchaseType: {
      type: String,
      enum: ["cart", "direct"],
      required: true,
      default: "cart",
    },
    items: [
      {
        productId: {
          type: Schema.Types.ObjectId,
          ref: "products",
          required: true,
        },
        colorId: {
          type: Schema.Types.ObjectId,
          ref: "colors",
          required: true,
        },
        name: { type: String, required: true },
        description: { type: String },
        quantity: {
          type: Number,
          required: true,
          min: 1,
          default: 1,
        },
        isPersonalized: { type: Boolean, default: false },
        personalizedName: { type: String, default: null },
        priceAtPurchase: { type: Number, required: true },
        priceAtPurchasePaise: { type: Number },
        subtotal: { type: Number, required: true },
        subtotalPaise: { type: Number },
        discountAllocatedPaise: { type: Number, default: 0 },
        addedFrom: {
          type: String,
          enum: ["cart", "direct", "wishlist"],
          default: "cart",
        },
        images: { type: [String], default: [] },
        sku: { type: String },
        variantName: { type: String, default: null },
      },
    ],
    pricing: {
      // New orders carry an immutable paise snapshot. The rupee fields remain
      // for historical orders and existing admin screens.
      version: { type: String },
      subtotal: { type: Number, required: true },
      advance: { type: Number, default: 0 },
      discount: {
        amount: { type: Number, default: 0 },
      },
      shipping: { type: Number, default: 0 },
      total: { type: Number, required: true },
      subtotalPaise: { type: Number },
      promoDiscountPaise: { type: Number },
      giftWrapPaise: { type: Number },
      deliveryFeePaise: { type: Number },
      totalPaise: { type: Number },
      dueNowPaise: { type: Number },
      dueOnDeliveryPaise: { type: Number },
    },
    promotion: {
      promotionId: { type: Schema.Types.ObjectId, ref: "Promotion" },
      code: String,
      revision: Number,
      state: { type: String, enum: ["reserved", "redeemed", "released"] },
      reservedUntil: Date,
    },
    shippingAddress: {
      fullName: { type: String, required: true },
      phone: { type: String, required: true },
      // Receipt email is optional; checkout can complete with only a phone.
      email: { type: String, default: "" },
      area: { type: String, required: true },
      street: { type: String, required: true },
      addressLine1: { type: String, default: "" },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
      country: { type: String, default: "India" },
      landmark: { type: String, default: "" },
      instructions: { type: String, default: "" },
    },
    billingAddress: {
      fullName: { type: String },
      phone: { type: String },
      email: { type: String },
      area: { type: String },
      street: { type: String },
      addressLine1: { type: String },
      city: { type: String },
      state: { type: String },
      pincode: { type: String },
      country: { type: String },
      landmark: { type: String },
      instructions: { type: String },
    },
    payment: {
      method: {
        type: String,
        enum: ["razorpay", "cod", "upi", "card", "netbanking", "wallet"],
        default: "razorpay",
      },
      status: {
        type: String,
        enum: [
          "pending",
          "processing",
          "cod-advance",
          "completed",
          "failed",
          "refunded",
          "partially_refunded",
        ],
        default: "pending",
        index: true,
      },
      razorpay: {
        orderId: { type: String },
        paymentId: { type: String },
        signature: { type: String },
      },
      verified: { type: Boolean, default: false },
      codAdvance: { type: Boolean, default: false },
      /** How the customer agreed to pay, independent of the gateway used. */
      collectionMethod: {
        type: String,
        enum: ["online", "cod"],
        default: "online",
      },
      transactionId: { type: String },
      paidAt: { type: Date },
      codCharges: { type: Number, default: 0 },
      gatewayLease: { type: String, select: false },
      gatewayLeaseExpiresAt: { type: Date, select: false },
      codCollectedAt: Date,
      codCollectionReference: String,
      codRemittedAt: Date,
      codRemittanceReference: String,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "payment_failed",
        "confirmed",
        "processing",
        "shipped",
        "out_for_delivery",
        "cod-advance",
        "delivered",
        "cancelled",
        "refunded",
        "returned",
        "exchange",
      ],
      default: "pending",
      index: true,
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        note: { type: String },
        updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
      },
    ],
    shipping: {
      carrier: { type: String },
      trackingNumber: { type: String },
      trackingUrl: { type: String },
      estimatedDelivery: { type: Date },
      shippedAt: { type: Date },
      outForDeliveryAt: { type: Date },
      deliveredAt: { type: Date },
      shiprocketOrderId: { type: Number, default: null },
      shiprocketShipmentId: { type: Number, default: null },
      rtoRequested: { type: Boolean, default: false, required: false },
      rtoOrderId: { type: Number, default: null },
      rtoStatus: { type: String },
      manual: Boolean,
      fulfillmentCostPaise: Number,
    },
    invoice: {
      invoiceNumber: { type: String },
      invoiceUrl: { type: String },
      generatedAt: { type: Date },
    },
    notes: {
      customer: { type: String },
      internal: { type: String },
    },
    packageId: { type: String, default: null },
    isGift: { type: Boolean, default: false },
    giftMessage: { type: String },
    giftWrap: { type: Boolean, default: false },
    giftWrapCharges: { type: Number, default: 0 },
    cancellation: {
      reason: { type: String },
      refundId: { type: String },
      cancelledBy: {
        type: String,
        enum: ["customer", "admin", "system"],
      },
      cancelledAt: { type: Date },
      refundStatus: {
        type: String,
        enum: ["pending", "initiated", "completed", "failed"],
      },
      refundAmount: { type: Number },
      refundRequestAt: { type: Date },
      refundedAt: { type: Date },
      refundError: { type: String },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ "promotion.promotionId": 1, "promotion.state": 1, "promotion.reservedUntil": 1, userId: 1 });

orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ "payment.razorpay.orderId": 1 });
orderSchema.index({ "payment.razorpay.paymentId": 1 });

orderSchema.virtual("orderAge").get(function () {
  return Math.floor(
    (Date.now() - (this as { createdAt: Date }).createdAt.getTime()) /
      (1000 * 60 * 60 * 24),
  );
});

orderSchema.pre("save", function (next) {
  const self = this as { isModified: (k: string) => boolean; status: string; statusHistory: { status: string; timestamp: Date }[] };
  if (self.isModified("status")) {
    self.statusHistory.push({
      status: self.status,
      timestamp: new Date(),
    });
  }
  next();
});

orderSchema.methods.canBeCancelled = function () {
  const cancellableStatuses = ["pending", "confirmed", "processing"];
  return cancellableStatuses.includes(this.status as string);
};

orderSchema.methods.canBeReturned = function () {
  if (this.status !== "delivered") return false;
  const deliveredAt = (this as { shipping?: { deliveredAt?: Date } }).shipping
    ?.deliveredAt;
  if (!deliveredAt) return false;
  const daysSinceDelivery = Math.floor(
    (Date.now() - new Date(deliveredAt).getTime()) / (1000 * 60 * 60 * 24),
  );
  return daysSinceDelivery <= 7;
};

orderSchema.statics.getOrdersByStatus = function (
  status: string,
  userId: string | null = null,
) {
  const query: Record<string, unknown> = { status };
  if (userId) query.userId = userId;
  return this.find(query).sort({ createdAt: -1 });
};

export type IOrder = InferSchemaType<typeof orderSchema>;

// Allow model re-compilation for seamless index sync
const OrderModel = (mongoose.models.orders ?? mongoose.model("orders", orderSchema)) as Model<IOrder>;

export default OrderModel;
