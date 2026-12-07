/**
 * @openapi
 * tags:
 *   - name: WhatsApp Webhooks
 *     description: Inbound events from the WhatsApp Cloud API
 *
 * /api/website/whatsapp/webhook:
 *   get:
 *     tags: [WhatsApp Webhooks]
 *     summary: Verify the Meta webhook callback URL
 *     description: |
 *       Called by Meta when the callback URL is saved in the app dashboard.
 *       Echoes `hub.challenge` as plain text when `hub.mode` is `subscribe`
 *       and `hub.verify_token` matches `META_WHATSAPP_VERIFY_TOKEN`.
 *     parameters:
 *       - in: query
 *         name: hub.mode
 *         required: true
 *         schema: { type: string, enum: [subscribe] }
 *       - in: query
 *         name: hub.verify_token
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: hub.challenge
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Challenge echoed as text/plain
 *       403:
 *         description: Wrong mode or verify token
 *       503:
 *         description: META_WHATSAPP_VERIFY_TOKEN is not configured
 *   post:
 *     tags: [WhatsApp Webhooks]
 *     summary: Receive WhatsApp message statuses and inbound messages
 *     description: |
 *       Called by Meta, not by the storefront or admin panel. Every request must
 *       carry `X-Hub-Signature-256`, an HMAC-SHA256 of the raw body keyed with
 *       `META_WHATSAPP_APP_SECRET`. Delivery states (sent, delivered, read,
 *       failed) are written to the OTP challenge that produced the message;
 *       inbound messages are only logged.
 *     responses:
 *       200:
 *         description: Event acknowledged
 *       401:
 *         description: Missing or invalid X-Hub-Signature-256
 *       429:
 *         description: Too many webhook requests
 *       500:
 *         description: App secret not configured or processing failed
 */

import { Router, raw } from "express";
import {
  handleWhatsAppWebhook,
  verifyWhatsAppWebhook,
} from "../../controller/web/whatsappWebhook.controller.js";
import rateLimit from "../../middleware/rateLimit.js";

const router = Router();

// Meta callback-URL verification (no signature, just the shared verify token)
router.get("/webhook", verifyWhatsAppWebhook);

// Event delivery — raw body is required for HMAC verification
router.post(
  "/webhook",
  raw({ type: "application/json" }),
  rateLimit.webhook,
  handleWhatsAppWebhook,
);

export default router;
