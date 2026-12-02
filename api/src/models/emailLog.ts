import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * One row per outbound email. Every send attempt made by `lib/nodemailer.ts`
 * is recorded here so the admin panel can show a mailbox, inspect failures and
 * resend them. The rendered HTML is stored so a retry does not need the
 * original template data.
 */
const emailLogSchema = new Schema(
  {
    to: { type: String, required: [true, "Recipient is required"], trim: true, lowercase: true },
    fromEmail: { type: String, default: null },
    subject: { type: String, required: true, default: "(no subject)" },
    // Template key from lib/nodemailer.ts, or "custom" for admin-composed mail.
    template: { type: String, default: null },
    // Rendered body — kept for preview and for resending a failed email.
    html: { type: String, default: "" },
    // Where the email originated: auth | order | contact | review | admin …
    source: { type: String, default: "system" },
    provider: { type: String, default: null },
    providerId: { type: String, default: null },
    status: {
      type: String,
      enum: ["sent", "failed"],
      required: true,
      default: "sent",
    },
    error: { type: String, default: null },
    attempts: { type: Number, default: 1, min: 1 },
    lastAttemptAt: { type: Date, default: Date.now },
    sentAt: { type: Date, default: null },
    // Delivery state reported by the provider webhook: sent | delivered |
    // delayed | bounced | complained | failed.
    deliveryStatus: { type: String, default: null },
    deliveredAt: { type: Date, default: null },
    lastEvent: { type: String, default: null },
    lastEventAt: { type: Date, default: null },
    // Set when an admin composed or resent the email.
    adminId: { type: Schema.Types.ObjectId, ref: "users", default: null },
    adminEmail: { type: String, default: null },
    meta: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

emailLogSchema.index({ status: 1, createdAt: -1 });
emailLogSchema.index({ to: 1, createdAt: -1 });
emailLogSchema.index({ createdAt: -1 });

export type IEmailLog = InferSchemaType<typeof emailLogSchema>;

const EmailLogModel: Model<IEmailLog> = mongoose.model<IEmailLog>("email_logs", emailLogSchema);
export default EmailLogModel;
