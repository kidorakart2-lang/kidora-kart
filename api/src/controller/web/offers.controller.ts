import type { Request, Response } from "express";
import Promotion from "../../models/promotion.js";
import Product from "../../models/product.js";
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
    const visibleRules = rules.filter((rule) => rule.kind !== "first_order" || !priorOrder);
    const bundleRules = visibleRules.filter((rule) => rule.kind === "buy_x_get_y" || rule.kind === "bundle");
    const productIds = [...new Set(bundleRules.flatMap((rule) => (rule.productIds ?? []).map(String)))];
    const categoryIds = [...new Set(bundleRules.flatMap((rule) => (rule.categoryIds ?? []).map(String)))];
    const variantIds = [...new Set(bundleRules.flatMap((rule) => (rule.variantIds ?? []).map(String)))];
    const hasGlobalOffer = bundleRules.some((rule) => !rule.productIds?.length && !rule.categoryIds?.length && !rule.variantIds?.length);
    const scopes = [
      ...(productIds.length ? [{ _id: { $in: productIds } }] : []),
      ...(categoryIds.length ? [{ category: { $in: categoryIds } }] : []),
      ...(variantIds.length ? [{ "variants._id": { $in: variantIds } }] : []),
    ];
    const candidateProducts = bundleRules.length
      ? await Product.find({
          status: "active", deletedAt: null, stock: { $gt: 0 },
          ...(hasGlobalOffer ? {} : { $or: scopes }),
        }).select("name slug image price discount_price stock colors category variants").sort({ createdAt: -1 }).limit(300).lean()
      : [];

    const offers = visibleRules.map((rule) => {
      const scoped = Boolean(rule.productIds?.length || rule.categoryIds?.length || rule.variantIds?.length);
      const matchingProducts = bundleRules.includes(rule)
        ? candidateProducts.filter((product) => !scoped ||
            rule.productIds?.some((id) => String(id) === String(product._id)) ||
            rule.categoryIds?.some((id) => product.category?.some((categoryId) => String(categoryId) === String(id))) ||
            rule.variantIds?.some((id) => product.variants?.some((variant) => String(variant._id) === String(id))))
        : [];
      return {
        id: String(rule._id),
        code: rule.code,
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
        variantIds: (rule.variantIds ?? []).map(String),
        eligibleProductIds: matchingProducts.map((product) => String(product._id)),
        products: matchingProducts.slice(0, 12).map((product) => ({
          id: String(product._id), name: product.name, slug: product.slug, image: product.image,
          price: product.price, discountPrice: product.discount_price ?? product.price,
          stock: product.stock, colorId: product.colors?.[0] ? String(product.colors[0]) : null,
        })),
        endsAt: rule.endsAt ?? null,
      };
    });
    success(res, { offers, firstOrderEligible: !priorOrder, signedIn: Boolean(userId) });
  } catch {
    fail(res, "Could not load offers.", 500);
  }
};
