import crypto from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import PhoneAuthChallenge from "../../models/phoneAuthChallenge.js";
import WhatsAppMessage from "../../models/whatsappMessage.js";

/**
 * Meta WhatsApp Cloud API webhooks.
 *
 * Verification (GET) — Meta calls the callback URL with
 * `hub.mode=subscribe`, `hub.verify_token` and `hub.challenge`. We must echo
 * `hub.challenge` verbatim when the token matches the one configured in the
 * Meta app dashboard.
 *
 * Events (POST) — every request carries `X-Hub-Signature-256:
 * sha256=<hex>`, an HMAC-SHA256 of the **raw** body keyed with the Meta app
 * secret. The body never reaches a JSON parser before this check, so the
 * signature covers the exact bytes Meta signed.
 */

const getRawBody = (req: Request): string =>
  typeof req.body === "string"
    ? req.body
    : Buffer.isBuffer(req.body)
      ? (req.body as Buffer).toString("utf8")
      : JSON.stringify(req.body ?? {});

/** Constant-time string comparison that also hides length differences. */
const safeEqual = (a: string, b: string): boolean => {
  const left = crypto.createHash("sha256").update(a).digest();
  const right = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(left, right);
};

/**
 * The global query sanitizer mangles keys containing dots (`hub.mode` becomes
 * `hubmode`), so the verification parameters are read from the raw URL.
 */
const queryFromUrl = (req: Request): URLSearchParams => {
  const queryIndex = req.originalUrl.indexOf("?");
  return new URLSearchParams(queryIndex === -1 ? "" : req.originalUrl.slice(queryIndex + 1));
};

const verifyMetaSignature = (req: Request, rawBody: string): boolean => {
  const secret = env.META_WHATSAPP_APP_SECRET;
  const header = req.headers["x-hub-signature-256"];
  if (!secret || typeof header !== "string" || !header.startsWith("sha256=")) return false;

  const provided = Buffer.from(header.slice("sha256=".length), "hex");
  const expected = Buffer.from(
    crypto.createHmac("sha256", secret).update(rawBody).digest("hex"),
    "hex",
  );

  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
};

interface WhatsAppStatus {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string; error_data?: { details?: string } }[];
}

interface WhatsAppMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
}

interface WhatsAppChangeValue {
  statuses?: WhatsAppStatus[];
  messages?: WhatsAppMessage[];
}

interface WhatsAppPayload {
  object?: string;
  entry?: { id?: string; changes?: { field?: string; value?: WhatsAppChangeValue }[] }[];
}

/**
 * Applies a delivery status to the challenge that sent the message. Matching on
 * `messageId` means statuses for messages sent before we tracked ids (or by
 * another app) are accepted and ignored, so Meta does not retry them forever.
 */
const applyStatus = async (status: WhatsAppStatus): Promise<void> => {
  if (!status.id || !status.status) return;

  const at = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();
  const update: Record<string, unknown> = {
    deliveryStatus: status.status,
    deliveryUpdatedAt: new Date(),
  };
  // Mirrors the challenge fields on the append-only message log, which is what
  // the admin panel reads.
  const logUpdate: Record<string, unknown> = {};

  switch (status.status) {
    case "sent":
      update.sentAt = at;
      logUpdate.status = "sent";
      logUpdate.sentAt = at;
      break;
    case "delivered":
      update.deliveredAt = at;
      logUpdate.status = "delivered";
      logUpdate.deliveredAt = at;
      break;
    case "read":
      update.deliveredAt = at;
      update.readAt = at;
      logUpdate.status = "read";
      logUpdate.deliveredAt = at;
      logUpdate.readAt = at;
      break;
    case "failed":
      update.deliveryError =
        status.errors?.[0]?.error_data?.details ??
        status.errors?.[0]?.title ??
        `WhatsApp message failed (code ${status.errors?.[0]?.code ?? "unknown"})`;
      logUpdate.status = "failed";
      logUpdate.failedAt = at;
      logUpdate.error = update.deliveryError;
      // Meta does not bill failed sends.
      logUpdate.costInr = 0;
      break;
    default:
      break;
  }

  const [challenge, log] = await Promise.all([
    PhoneAuthChallenge.updateOne({ messageId: status.id }, { $set: update }),
    Object.keys(logUpdate).length
      ? WhatsAppMessage.updateOne({ messageId: status.id }, { $set: logUpdate })
      : null,
  ]);
  if (challenge.matchedCount === 0 && !log?.matchedCount) {
    logger.info({ messageId: status.id, status: status.status }, "WhatsApp status for an untracked message");
    return;
  }
  if (status.status === "failed") {
    logger.warn(
      { messageId: status.id, error: update.deliveryError },
      "WhatsApp OTP delivery failed",
    );
  }
};

/**
 * GET /api/website/whatsapp/webhook
 * Meta's callback-URL verification. Answers with the raw challenge string.
 */
export const verifyWhatsAppWebhook = (req: Request, res: Response): void => {
  const params = queryFromUrl(req);
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");

  if (!env.META_WHATSAPP_VERIFY_TOKEN) {
    logger.error("WhatsApp webhook verification attempted but META_WHATSAPP_VERIFY_TOKEN is unset");
    res.status(503).json({ error: "WhatsApp webhook is not configured" });
    return;
  }

  if (mode !== "subscribe" || !token || !challenge || !safeEqual(token, env.META_WHATSAPP_VERIFY_TOKEN)) {
    logger.warn({ mode }, "WhatsApp webhook verification rejected: bad mode or verify token");
    res.status(403).json({ error: "Verification failed" });
    return;
  }

  res.status(200).type("text/plain").send(challenge);
};

/**
 * POST /api/website/whatsapp/webhook
 * Delivery/read/failure statuses for the OTP messages, plus inbound messages
 * (logged only — this app never replies on WhatsApp).
 */
export const handleWhatsAppWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!env.META_WHATSAPP_APP_SECRET) {
      logger.error("WhatsApp webhook received but META_WHATSAPP_APP_SECRET is unset");
      res.status(500).json({ error: "WhatsApp app secret not configured" });
      return;
    }

    const rawBody = getRawBody(req);

    if (!verifyMetaSignature(req, rawBody)) {
      logger.warn({ signature: req.headers["x-hub-signature-256"] }, "WhatsApp webhook rejected: invalid signature");
      res.status(401).json({ error: "Invalid signature" });
      return;
    }

    const payload = JSON.parse(rawBody) as WhatsAppPayload;
    if (payload.object !== "whatsapp_business_account") {
      // Not ours — acknowledge so Meta stops retrying.
      logger.info({ object: payload.object }, "WhatsApp webhook ignored: unexpected object");
      res.status(200).json({ received: true });
      return;
    }

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== "messages") continue;
        const value = change.value ?? {};

        for (const status of value.statuses ?? []) {
          await applyStatus(status);
        }

        for (const message of value.messages ?? []) {
          logger.info(
            { messageId: message.id, type: message.type },
            "WhatsApp inbound message received (not answered)",
          );
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (error) {
    logger.error({ err: error }, "WhatsApp webhook error");
    res.status(500).json({ error: "Webhook processing failed" });
  }
};
