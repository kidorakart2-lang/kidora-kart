import { Types } from "mongoose";
import { z } from "zod";
import Banner, { type IBanner } from "../models/banner.js";
import { bannerDevices, bannerPlacements, normalizeBannerPosition } from "../contracts/responsiveBanner.js";
import { bannerAssetKeys, deleteUnreferencedBannerAsset, ownedBannerKey } from "../lib/bannerAssets.js";
import { R2ImageUploadError, uploadToR2 } from "../lib/cloudflare.js";
import { ImageUploadError, imageProfiles } from "../lib/imageOptimization.js";
import { resolveBannerLink, normalizeBannerAssetUrl } from "../lib/bannerUrl.js";
import cache from "../lib/cache.js";
import { enqueue } from "../lib/jobQueue.js";
import { logger } from "../lib/logger.js";
import { invalidateStorefront } from "../lib/storefrontCache.js";

class BannerError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

const json = (value: unknown) => {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value) as unknown; } catch { return undefined; }
};
const position = z.string().transform((value, context) => {
  const normalized = normalizeBannerPosition(value);
  if (normalized) return normalized;
  context.addIssue({ code: "custom", message: "Focal points must contain two percentages between 0 and 100." });
  return z.NEVER;
});
const boolean = z.union([z.boolean(), z.enum(["true", "false"])]).transform((value) => value === true || value === "true");
const date = z.union([z.string().datetime({ offset: true }).transform((value) => new Date(value)), z.literal("").transform(() => null), z.null()]);
const link = z.union([
  z.object({ type: z.literal("external"), externalUrl: z.string().trim().min(1).max(2048) }),
  z.object({ type: z.enum(["product", "category", "subCategory", "subSubCategory"]), target: z.string().regex(/^[a-f0-9]{24}$/i) }),
  z.null(),
]);
const input = z.object({
  description: z.string().trim().min(1).max(300).optional(),
  title: z.string().trim().max(80).optional(),
  subtitle: z.string().trim().max(100).optional(),
  ctaLabel: z.string().trim().max(32).optional(),
  altText: z.string().trim().max(250).optional(),
  image: z.string().trim().max(2048).optional(),
  hideTextButton: boolean.optional(),
  status: boolean.optional(),
  order: z.coerce.number().int().min(0).max(1000).optional(),
  placement: z.enum(bannerPlacements).optional(),
  startsAt: date.optional(),
  endsAt: date.optional(),
  objectPosition: z.preprocess(json, z.object({ desktop: position.optional(), tablet: position.optional(), mobile: position.optional() }).strict()).optional(),
  removeImages: z.preprocess(json, z.array(z.enum(["tablet", "mobile"])).max(2)).optional(),
  link: z.preprocess(json, link).optional(),
  version: z.coerce.number().int().min(0).optional(),
});

export function bannerFailure(error: unknown) {
  if (error instanceof BannerError || error instanceof ImageUploadError) {
    return { status: error.status, message: error.message };
  }
  logger.error({ err: error }, "Banner save failed");
  return { status: 500, message: "Could not save the banner. Check the current banner and try again." };
}

export async function refreshBanners() {
  cache.del("bannerData");
  return invalidateStorefront(["homepage"]);
}

export async function cleanupBannerKeys(keys: string[], refreshBeforeDelete = false) {
  for (const key of keys) {
    if (refreshBeforeDelete) {
      await enqueue("delete-banner-asset", { key, refreshBeforeDelete });
      continue;
    }
    try {
      await deleteUnreferencedBannerAsset(key);
    } catch (error) {
      logger.warn({ err: error, key }, "Banner image cleanup queued for retry");
      await enqueue("delete-banner-asset", { key });
    }
  }
}

export async function saveBanner(
  body: unknown,
  files: Record<string, Express.Multer.File[]>,
  id?: string,
) {
  const parsed = input.safeParse(body ?? {});
  if (!parsed.success) throw new BannerError(parsed.error.issues[0]?.message || "Check banner details.");
  const { removeImages, image, objectPosition, link: requestedLink, version, ...fields } = parsed.data;
  if (id && !Types.ObjectId.isValid(id)) throw new BannerError("Banner not found.", 404);
  const current = id ? await Banner.findById(id).lean() : null;
  if (id && !current) throw new BannerError("Banner not found.", 404);
  if (version !== undefined && current && version !== (current.__v ?? 0)) {
    throw new BannerError("This banner was edited elsewhere. Reopen it before saving.", 409);
  }
  if (!current && !fields.description) throw new BannerError("Enter a banner description.");
  if (files.desktop?.length && files.image?.length) throw new BannerError("Choose one desktop image.");
  const desktop = files.desktop?.[0] ?? files.image?.[0];
  const placement = fields.placement ?? current?.placement ?? "homepage";
  if (placement === "homepage" && !desktop && !current) {
    throw new BannerError("Upload a desktop image for the homepage banner.");
  }
  const startsAt = fields.startsAt === undefined ? current?.startsAt : fields.startsAt;
  const endsAt = fields.endsAt === undefined ? current?.endsAt : fields.endsAt;
  if (startsAt && endsAt && startsAt >= endsAt) throw new BannerError("End time must follow the start time.");

  const set: Record<string, unknown> = { ...fields };
  const unset: Record<string, 1> = {};
  if (requestedLink !== undefined) {
    if (requestedLink === null) set.link = null;
    else {
      try {
        const { url, label } = await resolveBannerLink(requestedLink);
        set.link = requestedLink.type === "external" ? { type: "external", externalUrl: url, label } : { ...requestedLink, label };
      } catch {
        throw new BannerError("Enter a valid HTTP(S) link or choose an existing destination.");
      }
    }
  }
  if (image && image !== current?.image && !desktop) {
    const url = normalizeBannerAssetUrl(image);
    if (current?.images?.desktop) throw new BannerError("Upload a file to replace desktop artwork.");
    if (!url || ownedBannerKey(url)) throw new BannerError("Upload a file instead of entering a managed image URL.");
    set.image = url;
  }
  if (!current && !desktop && !set.image) throw new BannerError("Upload a banner image.");
  for (const device of bannerDevices) {
    if (objectPosition?.[device]) set[`objectPosition.${device}`] = objectPosition[device];
    if (removeImages?.some((value) => value === device)) {
      if (files[device]?.length) throw new BannerError(`Choose either replacement or removal for ${device}.`);
      unset[`images.${device}`] = 1;
    }
  }
  const uploaded: string[] = [];
  let saved;
  try {
    for (const device of bannerDevices) {
      const file = device === "desktop" ? desktop : files[device]?.[0];
      if (!file) continue;
      const asset = await uploadToR2(file, `banner/${device}`, 85, fields.description ?? current?.description, undefined, imageProfiles[device]);
      uploaded.push(asset.fileName);
      const { success: _success, ...metadata } = asset;
      set[`images.${device}`] = metadata;
      if (device === "desktop") set.image = asset.url;
    }
    if (current) {
      saved = await Banner.findOneAndUpdate({
        _id: current._id,
        updatedAt: current.updatedAt ?? { $exists: false },
        __v: current.__v ?? { $exists: false },
      }, { $set: set, $unset: unset, $inc: { __v: 1 } }, { new: true, runValidators: true });
      if (!saved) throw new BannerError("This banner changed while it was being saved. Reopen it and try again.", 409);
    } else {
      const document = new Banner();
      for (const [key, value] of Object.entries(set)) document.set(key, value);
      saved = await document.save();
    }
  } catch (error) {
    // A disconnected response can leave a committed write. Recheck references
    // before attempting cleanup, including when retrying from the job queue.
    if (error instanceof R2ImageUploadError && error.attemptedKey) uploaded.push(error.attemptedKey);
    await cleanupBannerKeys(uploaded);
    throw error;
  }
  const revalidation = await refreshBanners();
  if (current) {
    const retained = new Set(bannerAssetKeys(saved as IBanner));
    await cleanupBannerKeys(bannerAssetKeys(current).filter((key) => !retained.has(key)), !revalidation.success);
  }
  return { saved, revalidation };
}
