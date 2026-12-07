import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * One row per outbound WhatsApp attempt. `PhoneAuthChallenge` is keyed by the
 * phone number and is overwritten on every resend (and TTL-expired), so it can
 * not answer "what did we send and what did it cost". This collection keeps
 * that history for the admin panel and is updated by the delivery webhook.
 */
const whatsappMessageSchema = new Schema(
  {
    phone: { type: String, required: true, trim: true },
    purpose: { type: String, default: "login" },
    template: { type: String, default: null },
    language: { type: String, default: null },
    // Template category used for pricing: authentication | utility | marketing.
    category: { type: String, default: "authentication" },
    // Meta's wamid — null when the send was rejected before Meta accepted it.
    messageId: { type: String, default: null },
    status: {
      type: String,
      enum: ["sent", "delivered", "read", "failed"],
      required: true,
      default: "sent",
    },
    // Estimated Meta charge in INR. Zero for failed sends.
    costInr: { type: Number, default: 0, min: 0 },
    error: { type: String, default: null },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

whatsappMessageSchema.index({ createdAt: -1 });
whatsappMessageSchema.index({ status: 1, createdAt: -1 });
whatsappMessageSchema.index({ phone: 1, createdAt: -1 });
whatsappMessageSchema.index({ messageId: 1 });

export type IWhatsAppMessage = InferSchemaType<typeof whatsappMessageSchema>;

const WhatsAppMessageModel: Model<IWhatsAppMessage> = mongoose.model<IWhatsAppMessage>(
  "whatsappmessages",
  whatsappMessageSchema,
);
export default WhatsAppMessageModel;
