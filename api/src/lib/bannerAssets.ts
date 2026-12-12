import type { FilterQuery } from "mongoose";
import { bannerDevices } from "../contracts/responsiveBanner.js";
import Banner, { type IBanner } from "../models/banner.js";
import HomePage from "../models/homePage.js";
import { deleteFromR2, getPublicUrlBase } from "./cloudflare.js";

// Keys must match this application's generated names. Keys are never accepted
// from a multipart body or a cleanup endpoint.
const bannerKey = /^(?:banner\/(?:desktop|tablet|mobile)|banners)\/[a-z\d-]+-[a-f\d]{16}-\d{13}\.webp$/;

export function ownedBannerKey(value: string) {
  const base = getPublicUrlBase();
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const key = url.startsWith(base) ? url.slice(base.length) : "";
  return bannerKey.test(key) ? key : undefined;
}

export function bannerAssetKeys(banner: Pick<IBanner, "image" | "images">) {
  return [...new Set([banner.image, ...bannerDevices.map((device) => banner.images?.[device]?.url)]
    .map((url) => url ? ownedBannerKey(url) : undefined)
    .filter((key): key is string => Boolean(key)))];
}

export async function deleteUnreferencedBannerAsset(key: string) {
  if (!bannerKey.test(key)) throw new Error("Invalid banner storage key");
  // A legacy record can still use an older hostname for the same R2 object.
  const sameObject = { $regex: `/${key.replace(".", "\\.")}(?:[?#].*)?$` };
  const filter: FilterQuery<IBanner> = { $or: [
    { image: sameObject },
    ...bannerDevices.map((device) => ({ [`images.${device}.url`]: sameObject })),
  ] };
  const [banner, home] = await Promise.all([
    Banner.exists(filter),
    HomePage.exists({ $or: [
      { "sections.config.bannerImage": sameObject },
      { "sections.config.cells.image": sameObject },
      { "sections.config.items.image": sameObject },
    ] }),
  ]);
  if (!banner && !home) await deleteFromR2(key);
}
