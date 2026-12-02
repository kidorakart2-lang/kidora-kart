import { Router } from "express";
import { z } from "zod";
import protect, { adminOnly, csrfProtection } from "../../middleware/authMiddleware.js";
import { invalidateStorefront } from "../../lib/storefrontCache.js";

const router = Router();
router.post("/revalidate", protect, adminOnly, csrfProtection, async (req, res) => {
  const parsed = z.object({ tags: z.array(z.string().regex(/^[a-zA-Z0-9:_-]{1,160}$/)).min(1).max(50) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, revalidated: [], error: "Invalid cache tags" });
  const result = await invalidateStorefront(parsed.data.tags);
  return res.status(result.success ? 200 : 502).json(result);
});
export default router;
