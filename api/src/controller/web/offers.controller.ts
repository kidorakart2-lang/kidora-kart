import type { Request, Response } from "express";
import Promotion from "../../models/promotion.js";
import { hasPriorOrder, offerLabel } from "../../services/promotion.service.js";
import { fail, success } from "../../utils/responses.js";

/**
 * Public list of active automatic offers so the product page and cart can show
 * them. Signed-in shoppers with an earlier order do not get the first-order
 * offer here or at checkout.
 */
export const listOffers = async (req: Request, res: Response): Promise<void> => {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    const now = new Date();
    const userId = req.user?.role === "user" && req.user._id ? String(req.user._id) : undefined;
    const rules = await Promotion.find({
      status: "active",
      discoverable: true,
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
        { $or: [{ customerIds: { $size: 0 } }, ...(userId ? [{ customerIds: userId }] : [])] },
      ],
    }).sort({ createdAt: -1 }).limit(50).lean();

    const priorOrder = Boolean(userId && await hasPriorOrder(userId));
    const offers = rules
      .filter((rule) => rule.kind !== "first_order" || !priorOrder)
      .map((rule) => ({
        id: String(rule._id),
        kind: rule.kind,
        title: offerLabel(rule),
        label: offerLabel(rule),
        value: rule.value,
        buyQuantity: rule.buyQuantity ?? null,
        freeQuantity: rule.freeQuantity ?? null,
        bundlePricePaise: rule.bundlePricePaise ?? null,
        minimumSubtotalPaise: rule.minimumSubtotalPaise ?? 0,
        categoryIds: (rule.categoryIds ?? []).map(String),
        productIds: (rule.productIds ?? []).map(String),
        endsAt: rule.endsAt ?? null,
      }));
    success(res, { offers, firstOrderEligible: !priorOrder, signedIn: Boolean(userId) });
  } catch {
    fail(res, "Could not load offers.", 500);
  }
};
