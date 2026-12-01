/**
 * @openapi
 * tags:
 *   - name: Admin - Emails
 *     description: Admin mailbox — sent/failed email log, resend and compose
 *
 * /api/admin/email/list:
 *   post:
 *     tags: [Admin - Emails]
 *     summary: List logged emails (paginated, filterable by status/search)
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Email list with mailbox stats
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *       500:
 *         description: Internal server error
 *
 * /api/admin/email/details:
 *   post:
 *     tags: [Admin - Emails]
 *     summary: Get one logged email including its rendered HTML
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Email details
 *       404:
 *         description: Email not found
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *
 * /api/admin/email/retry:
 *   post:
 *     tags: [Admin - Emails]
 *     summary: Resend one or more stored emails (used for failed emails)
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Resend result per recipient
 *       400:
 *         description: No email selected
 *       503:
 *         description: No email provider configured
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *
 * /api/admin/email/send:
 *   post:
 *     tags: [Admin - Emails]
 *     summary: Send a new email to one or more recipients
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Email sent to every recipient
 *       207:
 *         description: Partial success — some recipients failed
 *       400:
 *         description: Invalid recipients, subject or body
 *       503:
 *         description: No email provider configured
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *
 * /api/admin/email/recipients:
 *   post:
 *     tags: [Admin - Emails]
 *     summary: Search users to pick compose recipients
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Matching users (id, name, email)
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *
 * /api/admin/email/status:
 *   get:
 *     tags: [Admin - Emails]
 *     summary: Email provider configuration status
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Provider status (Resend/Gmail configured, from address)
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 */

import { Router } from "express";
import {
  list,
  details,
  retry,
  send,
  recipients,
  status,
} from "../../controller/admin/emailAdmin.controller.js";
import protect, { adminOnly, csrfProtection } from "../../middleware/authMiddleware.js";
import { uploadNone } from "../../middleware/uploadMiddleware.js";

const router = Router();

router.post("/list", protect, adminOnly, uploadNone, list);
router.post("/details", protect, adminOnly, uploadNone, details);
router.post("/retry", protect, adminOnly, csrfProtection, uploadNone, retry);
router.post("/send", protect, adminOnly, csrfProtection, uploadNone, send);
router.post("/recipients", protect, adminOnly, uploadNone, recipients);
router.get("/status", protect, adminOnly, status);

export default router;
