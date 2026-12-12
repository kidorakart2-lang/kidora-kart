import sharp from "sharp";
import { bannerSpec, maxImageEdge, maxImagePixels } from "../contracts/responsiveBanner.js";

export interface ImageOptimizationProfile {
  width: number;
  height?: number;
  quality: number;
  effort: number;
  fit: "inside" | "cover" | "contain";
  withoutEnlargement: boolean;
}

const bounds = { fit: "inside", withoutEnlargement: true } as const;
export const imageProfiles = {
  desktop: { ...bounds, ...bannerSpec.desktop, quality: 85, effort: 4 },
  tablet: { ...bounds, ...bannerSpec.tablet, quality: 85, effort: 4 },
  mobile: { ...bounds, ...bannerSpec.mobile, quality: 85, effort: 4 },
  product: { ...bounds, width: 1200, height: 1600, quality: 85, effort: 4 },
  category: { ...bounds, width: 800, height: 800, quality: 82, effort: 4 },
  avatar: { ...bounds, width: 400, height: 400, quality: 80, effort: 3 },
  thumbnail: { ...bounds, width: 400, height: 400, quality: 75, effort: 3 },
  default: { ...bounds, width: 1200, height: 1600, quality: 80, effort: 3 },
  // Preserve sizing and encoding for current catalog/media callers.
  legacy: { ...bounds, width: 1200, quality: 80, effort: 3 },
} satisfies Record<string, ImageOptimizationProfile>;

export class ImageUploadError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

const formats: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function optimizeImage(buffer: Buffer, profile: ImageOptimizationProfile, mimeType?: string) {
  const pipeline = sharp(buffer, { limitInputPixels: maxImagePixels, failOn: "warning" });
  try {
    const metadata = await pipeline.metadata();
    const expected = formats[metadata.format ?? ""];
    if (!expected || (mimeType && mimeType !== expected) || (metadata.pages ?? 1) > 1) {
      throw new ImageUploadError("Choose a still JPEG, PNG or WebP image with a matching file type.");
    }
    const originalWidth = metadata.autoOrient.width;
    const originalHeight = metadata.autoOrient.height;
    if (!originalWidth || !originalHeight || Math.max(originalWidth, originalHeight) > maxImageEdge) {
      throw new ImageUploadError("Image dimensions exceed the supported limit.");
    }
    const { data, info } = await pipeline.rotate().resize({
      width: profile.width,
      height: profile.height,
      fit: profile.fit,
      withoutEnlargement: profile.withoutEnlargement,
    }).webp({ quality: profile.quality, effort: profile.effort }).toBuffer({ resolveWithObject: true });
    return { data, originalWidth, originalHeight, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    throw new ImageUploadError("The image is corrupted, unsupported or exceeds the decoded size limit.");
  }
}
