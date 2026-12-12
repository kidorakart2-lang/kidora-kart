import crypto from "crypto";
import path from "path";
import { imageProfiles, optimizeImage, ImageUploadError, type ImageOptimizationProfile } from "./imageOptimization.js";
import {
  s3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from "../config/cloudflare.config.js";
import { env } from "../config/env.js";
import { logger } from "./logger.js";

interface MulterFile {
  buffer: Buffer;
  originalname: string;
  mimetype?: string;
}

interface UploadResult {
  success: boolean;
  url: string;
  fileName: string;
  width: number;
  height: number;
  size: number;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  mimeType: string;
}

export class R2ImageUploadError extends ImageUploadError {
  constructor(readonly attemptedKey?: string) {
    super("Image storage could not accept the upload. Retry the save.", 502);
  }
}

const maxConcurrentUploads = 2;
const maxQueuedUploads = 140;
const storageTimeoutMs = 30_000;
let activeUploads = 0;
const waitingUploads: (() => void)[] = [];

async function withUploadSlot<T>(task: () => Promise<T>) {
  if (activeUploads >= maxConcurrentUploads) {
    if (waitingUploads.length >= maxQueuedUploads) throw new ImageUploadError("Image uploads are busy. Try again shortly.", 503);
    await new Promise<void>((resolve) => waitingUploads.push(resolve));
  } else {
    activeUploads++;
  }
  try {
    return await task();
  } finally {
    const next = waitingUploads.shift();
    if (next) next();
    else activeUploads--;
  }
}

/**
 * Generate a unique filename with folder structure.
 * If `customName` is provided, it's used as the base name instead of the original filename.
 */
const generateFileName = (
  originalName: string,
  folder = "",
  customName?: string,
): string => {
  const timestamp = Date.now();
  const randomString = crypto.randomBytes(8).toString("hex");
  const ext = path.extname(originalName).toLowerCase();
  const name = (customName || path.basename(originalName, ext))
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "image";
  return `${
    folder ? `${folder}/` : ""
  }${name}-${randomString}-${timestamp}.webp`;
};

/**
 * Get the R2 public URL base (with trailing slash).
 * Uses the public CDN for browser-visible object URLs.
 */
export const getPublicUrlBase = (): string => {
  if (env.CLOUDFLARE_PUBLIC_URL) {
    const value = env.CLOUDFLARE_PUBLIC_URL.trim();
    const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    return url.replace(/\/+$/, "") + "/";
  }
  const host = env.CDN_HOST.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return `https://${host}/`;
};

/**
 * Build the full public URL for an R2 object key.
 */
const getPublicUrl = (key: string): string => {
  return `${getPublicUrlBase()}${key}`;
};

/**
 * Upload file to Cloudflare R2.
 */
export const uploadToR2 = async (
  file: MulterFile,
  folder = "users",
  quality = 80,
  customName?: string,
  objectKey?: string,
  profile: ImageOptimizationProfile = imageProfiles.legacy,
): Promise<UploadResult> => withUploadSlot(async () => {
  const startedAt = performance.now();
  let attemptedKey: string | undefined;
  try {
    if (objectKey && !/^(?:[a-z\d_-]+\/)*[a-z\d_-]+(?:\.[a-z\d]+)?$/i.test(objectKey)) {
      throw new ImageUploadError("Invalid image storage path.");
    }
    const fileName = objectKey
      ? `${objectKey.replace(/\.[a-z\d]+$/i, "")}.webp`
      : generateFileName(file.originalname, folder, customName);
    const mimeType = "image/webp";
    const { data, ...dimensions } = await optimizeImage(file.buffer, {
      ...profile, quality: folder === "banner" ? 85 : quality || profile.quality,
    }, file.mimetype);
    const transformedAt = performance.now();

    const command = new PutObjectCommand({
      Bucket: env.CLOUDFLARE_BUCKET_NAME,
      Key: fileName,
      Body: data,
      ContentType: mimeType,
      CacheControl: "public, max-age=31536000, immutable",
      IfNoneMatch: "*",
    });

    if (!objectKey) attemptedKey = fileName;
    await s3Client.send(command, { abortSignal: AbortSignal.timeout(storageTimeoutMs) });
    logger.info({
      folder,
      inputBytes: file.buffer.length,
      outputBytes: data.length,
      ...dimensions,
      compressionPercent: Math.round(100 * (1 - data.length / file.buffer.length)),
      transformMs: Math.round(transformedAt - startedAt),
      transferMs: Math.round(performance.now() - transformedAt),
    }, "R2 image upload completed");

    const fileUrl = getPublicUrl(fileName);

    return {
      success: true,
      url: fileUrl,
      fileName,
      ...dimensions,
      size: data.length,
      originalSize: file.buffer.length,
      mimeType,
    };
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    logger.error({ err: error }, "R2 Upload Error");
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    // A precondition failure means this key may belong to an earlier upload.
    throw new R2ImageUploadError(status === 409 || status === 412 ? undefined : attemptedKey);
  }
});

/**
 * Delete file from Cloudflare R2
 */
export const deleteFromR2 = async (
  fileName: string,
): Promise<{ success: boolean; message: string }> => {
  try {
    const command = new DeleteObjectCommand({
      Bucket: env.CLOUDFLARE_BUCKET_NAME,
      Key: fileName,
    });

    await s3Client.send(command, { abortSignal: AbortSignal.timeout(storageTimeoutMs) });

    return {
      success: true,
      message: "File deleted successfully",
    };
  } catch (error) {
    logger.error({ err: error }, "R2 Delete Error");
    throw new Error("Failed to delete file from Cloudflare R2");
  }
};

/**
 * Upload multiple files
 */
export const uploadMultipleToR2 = async (
  files: MulterFile[],
  folder = "products",
  customName?: string,
): Promise<UploadResult[]> => {
  try {
    const results: UploadResult[] = [];
    for (const file of files) results.push(await uploadToR2(file, folder, 80, customName));
    return results;
  } catch (error) {
    logger.error({ err: error }, "R2 Multiple Upload Error");
    throw new Error("Failed to upload files to Cloudflare R2");
  }
};
