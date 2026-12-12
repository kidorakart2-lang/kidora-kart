import Banner from "../../models/banner.js";
import Product from "../../models/product.js";
import Category from "../../models/category.js";
import SubCategory from "../../models/subCategory.js";
import SubSubCategory from "../../models/subSubCategory.js";
import cache from "../../lib/cache.js";
import { bannerCacheSeconds, bannerDevices } from "../../contracts/responsiveBanner.js";
import type { IBanner } from "../../models/banner.js";
import { normalizeBannerAssetUrl, normalizeExternalBannerUrl, resolveBannerLink } from "../../lib/bannerUrl.js";
import type { Request, Response } from "express";
import { Types } from "mongoose";

const publicFields = "image images objectPosition altText title subtitle ctaLabel description hideTextButton placement startsAt endsAt link";

function publicBanner(banner: IBanner & { _id: unknown }, url: string | null) {
  const images = Object.fromEntries(bannerDevices.flatMap((device) => {
    const image = banner.images?.[device];
    const src = image?.url && normalizeBannerAssetUrl(image.url);
    return src ? [[device, { url: src, width: image.width, height: image.height }]] : [];
  }));
  return {
    _id: banner._id, image: normalizeBannerAssetUrl(banner.image || ""), images,
    objectPosition: banner.objectPosition, altText: banner.altText, title: banner.title,
    subtitle: banner.subtitle, ctaLabel: banner.ctaLabel, description: banner.description,
    hideTextButton: banner.hideTextButton, placement: banner.placement,
    link: banner.link ? { type: banner.link.type, url } : null,
  };
}

interface ModelWithSlug {
  _id: string;
  slug: string;
}

const fetchBanners = async () => {
  const banners = await Banner.find({ deletedAt: null, status: true })
    .select(publicFields)
    .sort({ order: 1, _id: -1 })
    .lean();

  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const subCategoryIds: string[] = [];
  const subSubCategoryIds: string[] = [];

  for (const b of banners) {
    const link = b.link;
    if (!link || !link.type || !link.target) continue;
    if (link.type === "product") productIds.push(String(link.target));
    else if (link.type === "category") categoryIds.push(String(link.target));
    else if (link.type === "subCategory") subCategoryIds.push(String(link.target));
    else if (link.type === "subSubCategory") subSubCategoryIds.push(String(link.target));
  }

  const [products, categories, subCategories, subSubCategories] = await Promise.all([
    productIds.length > 0
      ? Product.find({ _id: { $in: productIds } }).select("slug").lean()
      : [],
    categoryIds.length > 0
      ? Category.find({ _id: { $in: categoryIds } }).select("slug").lean()
      : [],
    subCategoryIds.length > 0
      ? SubCategory.find({ _id: { $in: subCategoryIds } }).select("slug").lean()
      : [],
    subSubCategoryIds.length > 0
      ? SubSubCategory.find({ _id: { $in: subSubCategoryIds } }).select("slug").lean()
      : [],
  ]);

  const productSlugMap = new Map<string, string>(
    (products as ModelWithSlug[]).map((p) => [String(p._id), p.slug]),
  );
  const categorySlugMap = new Map<string, string>(
    (categories as ModelWithSlug[]).map((c) => [String(c._id), c.slug]),
  );
  const subCategorySlugMap = new Map<string, string>(
    (subCategories as ModelWithSlug[]).map((s) => [String(s._id), s.slug]),
  );
  const subSubCategorySlugMap = new Map<string, string>(
    (subSubCategories as ModelWithSlug[]).map((s) => [String(s._id), s.slug]),
  );

  return banners.map((b) => {
    const link = b.link as (typeof b.link) & { url?: string | null } | null;

    let url: string | null = null;
    if (link?.type === "external") {
      try {
        url = link.externalUrl ? normalizeExternalBannerUrl(link.externalUrl) : null;
      } catch {
        url = null;
      }
    } else if (link?.type === "product") {
      const slug = productSlugMap.get(String(link.target));
      if (slug) url = `/product-details/${slug}`;
    } else if (link?.type === "category") {
      const slug = categorySlugMap.get(String(link.target));
      if (slug) url = `/category/${slug}`;
    } else if (link?.type === "subCategory") {
      const slug = subCategorySlugMap.get(String(link.target));
      if (slug) url = `/category/${slug}`;
    } else if (link?.type === "subSubCategory") {
      const slug = subSubCategorySlugMap.get(String(link.target));
      if (slug) url = `/category/${slug}`;
    }

    return { startsAt: b.startsAt, endsAt: b.endsAt, banner: publicBanner(b, url) };
  });
};

export async function bannerController(_req: Request, res: Response) {
  try {
    let rows = cache.get<Awaited<ReturnType<typeof fetchBanners>>>("bannerData");
    if (!rows) {
      rows = await fetchBanners();
      cache.set("bannerData", rows, bannerCacheSeconds);
    }
    const now = new Date();
    const data = rows.filter(({ startsAt, endsAt }) => (!startsAt || startsAt <= now) && (!endsAt || endsAt > now));
    res.json({ _status: true, _data: data.map(({ banner }) => banner) });
  } catch {
    res.status(500).json({ _status: false, _message: "Failed to fetch banners", _data: [] });
  }
}

/**
 * GET /api/website/banner/:id
 * Returns a single active banner by its ID with resolved links.
 * Used by category pages to display a category-specific banner.
 */
export async function getBannerById(req: Request, res: Response) {
  try {
    const id = req.params.id;
    if (typeof id !== "string" || !Types.ObjectId.isValid(id)) {
      res.status(404).json({ _status: false, _message: "Banner not found", _data: null });
      return;
    }
    const now = new Date();
    const banner = await Banner.findOne({
      _id: id, deletedAt: null, status: true,
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      ],
    }).select(publicFields).lean();
    if (!banner) {
      res.status(404).json({ _status: false, _message: "Banner not found", _data: null });
      return;
    }
    const link = banner.link;
    let url: string | null = null;
    if (link) {
      try {
        if (link.type === "external" && link.externalUrl) {
          url = normalizeExternalBannerUrl(link.externalUrl);
        } else if (link.target && link.type !== "external") {
          url = (await resolveBannerLink({ type: link.type, target: String(link.target) })).url;
        }
      } catch { /* Obsolete destinations are omitted. */ }
    }
    res.json({ _status: true, _data: publicBanner(banner, url) });
  } catch {
    res.status(500).json({ _status: false, _message: "Failed to fetch banner", _data: null });
  }
}
