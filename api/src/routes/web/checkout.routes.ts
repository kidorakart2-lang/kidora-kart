import { Router } from "express";
import {
  getCheckoutConfig,
  quoteCheckout,
  saveIntent,
  readIntent,
  submitIntent,
} from "../../controller/web/checkout.controller.js";
import { optionalAuth } from "../../middleware/authMiddleware.js";
import { storefrontMutation } from "../../lib/customerAuthFlow.js";
import rateLimit from "../../middleware/rateLimit.js";

const router = Router();
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

/** Public policy values the storefront needs before rendering checkout. */
router.get("/config", getCheckoutConfig);

/** Server-owned quote. Guest requests send lines; signed-in carts are read server-side. */
router.post("/quote", storefrontMutation, optionalAuth, rateLimit.cartActions, quoteCheckout);
router.post("/intent", storefrontMutation, optionalAuth, rateLimit.orderCreate, saveIntent);
router.get("/intent/:intentId", optionalAuth, rateLimit.orderRead, readIntent);
router.post("/submit", storefrontMutation, optionalAuth, rateLimit.orderCreate, submitIntent);

export default router;
