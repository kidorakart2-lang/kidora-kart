/**
 * @openapi
 * tags:
 *   - name: Admin - WhatsApp
 *     description: WhatsApp message log — every OTP sent, its delivery state and estimated Meta cost
 *
 * /api/admin/whatsapp/list:
 *   post:
 *     tags: [Admin - WhatsApp]
 *     summary: List sent WhatsApp messages (paginated, filterable by status/search)
 *     security:
 *       - BearerAuth: []
 *       - CookieAuth: []
 *     responses:
 *       200:
 *         description: Message list with delivery counts and estimated cost
 *       401:
 *         description: Not authorized
 *       403:
 *         description: Forbidden
 *       500:
 *         description: Internal server error
 */

import { Router } from "express";
import { list } from "../../controller/admin/whatsappAdmin.controller.js";
import protect, { adminOnly } from "../../middleware/authMiddleware.js";
import { uploadNone } from "../../middleware/uploadMiddleware.js";

const router = Router();

router.post("/list", protect, adminOnly, uploadNone, list);

export default router;
