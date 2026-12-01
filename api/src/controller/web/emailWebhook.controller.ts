import crypto from "crypto";
import type { Request, Response } from "express";
import EmailLogModel from "../../models/emailLog.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";

/**
 * Resend delivers webhooks signed with Svix.
 *
 * Signing scheme:
 *   signedContent = `${svix-id}.${svix-timestamp}.${rawBody}`
 *   signature     = base64( HMAC-SHA256( key = base64decode(secret minus "whsec_"), signedContent ) )
 *
 * The `svix-signature` header holds space-separated `v1,<signature>` entries;
 * more than one appears while a secret is being rotated.
 */
const SVIX_TOLERANCE_SECONDS = 5 * 60;

const getRawBody = (req: Request): string =>
  typeof req.body === "string"
    ? req.body
    : Buffer.isBuffer(req.body)
      ? (req.body as Buffer).toString("utf8")
      : JSON.stringify(req.body ?? {});

const verifySvixSignature = (req: Request, rawBody: string): boolean => {
  const secret = env.RESEND_WEBHOOK_SECRET;
  if (!secret) return false;

  const id = req.headers["svix-id"];
  const timestamp = req.headers["svix-timestamp"];
  const signatures = req.headers["svix-signature"];

  if (typeof id !== "string" || typeof timestamp !== "string" || typeof signatures !== "string") {
    return false;
  }

  // Replay protection — reject anything older than the tolerance window.
  const timestampSeconds = Number(timestamp);
  if (
    !Number.isFinite(timestampSeconds) ||
    Math.abs(Date.now() / 1000 - timestampSeconds) > SVIX_TOLERANCE_SECONDS
  ) {
    return false;
  }

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto
    .createHmac("sha256", key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");
  const expectedBuffer = Buffer.from(expected);

  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    if (version !== "v1" || !signature) return false;
    const candidate = Buffer.from(signature);
    return (
      candidate.length === expectedBuffer.length &&
      crypto.timingSafeEqual(candidate, expectedBuffer)
    );
  });
};

interface ResendEventData {
  email_id?: string;
  to?: string[] | string;
  subject?: string;
  bounce?: { message?: string; type?: string };
  failed?: { reason?: string };
}

/**
 * POST /api/website/email/webhook/resend
 * Updates the email log with Resend delivery events (delivered, bounced, …)
 * so the admin mailbox reflects what actually happened to each email.
 */
export const handleResendWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!env.RESEND_WEBHOOK_SECRET) {
      res.status(500).json({ error: "Resend webhook secret not configured" });
      return;
    }

    const rawBody = getRawBody(req);

    if (!verifySvixSignature(req, rawBody)) {
      logger.warn(
        { id: req.headers["svix-id"] },
        "Resend webhook rejected: invalid signature or stale timestamp",
      );
      res.status(400).json({ error: "Invalid signature" });
      return;
    }

    const payload = JSON.parse(rawBody) as { type?: string; data?: ResendEventData };
    const type = payload.type ?? "";
    const data = payload.data ?? {};
    const emailId = data.email_id;

    if (!emailId) {
      res.status(400).json({ error: "Payload is missing data.email_id" });
      return;
    }

    const update: Record<string, unknown> = {
      lastEvent: type,
      lastEventAt: new Date(),
    };

    switch (type) {
      case "email.sent":
        update.deliveryStatus = "sent";
        break;
      case "email.delivered":
        update.deliveryStatus = "delivered";
        update.deliveredAt = new Date();
        break;
      case "email.delivery_delayed":
        update.deliveryStatus = "delayed";
        break;
      case "email.bounced":
        update.deliveryStatus = "bounced";
        update.status = "failed";
        update.error = data.bounce?.message ?? "Email bounced";
        break;
      case "email.complained":
        update.deliveryStatus = "complained";
        update.status = "failed";
        update.error = "Recipient marked the email as spam";
        break;
      case "email.failed":
        update.deliveryStatus = "failed";
        update.status = "failed";
        update.error = data.failed?.reason ?? "Delivery failed";
        break;
      default:
        // email.opened / email.clicked / email.scheduled — engagement only,
        // recorded in lastEvent without changing the delivery state.
        break;
    }

    const result = await EmailLogModel.updateOne({ providerId: emailId }, { $set: update });

    if (result.matchedCount === 0) {
      // Sent outside this app, or before email logging existed — accept and move on
      // so Resend does not retry indefinitely.
      logger.info({ type, emailId }, "Resend webhook for an email with no matching log entry");
    }

    res.status(200).json({ received: true });
  } catch (error) {
    logger.error({ err: error }, "Resend webhook error");
    res.status(500).json({ error: "Webhook processing failed" });
  }
};
