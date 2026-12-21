import { Router } from "express";
import { listOffers } from "../../controller/web/offers.controller.js";
import { optionalAuth } from "../../middleware/authMiddleware.js";

const router = Router();
router.get("/", optionalAuth, listOffers);

export default router;
