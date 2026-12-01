/**
 * @openapi
 * tags:
 *   - name: Email Webhooks
 *     description: Inbound delivery events from the email provider
 *
 * /api/website/email/webhook/resend:
 *   post:
 *     tags: [Email Webhooks]
 *     summary: Receive Resend delivery events (Svix-signed)
 *     description: |
 *       Called by Resend, not by the storefront or admin panel. Updates the
 *       email log with delivery results such as delivered, delayed, bounced,
 *       complained and failed.
 *
 *       Signature verification uses the Svix scheme: an HMAC-SHA256 of
 *       `svix-id.svix-timestamp.rawBody` keyed with `RESEND_WEBHOOK_SECRET`,
 *       compared against the `svix-signature` header within a 5 minute window.
 *     responses:
 *       200:
 *         description: Event accepted
 *       400:
 *         description: Invalid signature or malformed payload
 *       429:
 *         description: Too many webhook requests
 *       500:
 *         description: Webhook secret not configured or processing failed
 */

import { Router } from "express";
import { raw } from "express";
import { handleResendWebhook } from "../../controller/web/emailWebhook.controller.js";
import rateLimit from "../../middleware/rateLimit.js";

const router = Router();

router.post(
  "/webhook/resend",
  raw({ type: "application/json" }),
  rateLimit.webhook,
  handleResendWebhook,
);

export default router;
