import multer from "multer";
import path from "path";
import type { Request } from "express";
import type { RequestHandler } from "express";
import { bannerDevices, bannerMaxFileBytes } from "../contracts/responsiveBanner.js";

// Configure multer for memory storage
const storage = multer.memoryStorage();

// File filter for images only — validates extension and mimetype.
// Magic-byte verification via Sharp is intentionally omitted because:
//   - Sharp validates the format during actual image processing in uploadToR2
//   - This avoids processing every uploaded file through Sharp twice
const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
): void => {
  const allowedTypes = /jpeg|jpg|png|webp/;
  const extname = allowedTypes.test(
    path.extname(file.originalname).toLowerCase(),
  );
  const mimetype = allowedTypes.test(file.mimetype);

  if (!mimetype || !extname) {
    cb(
      new Error("Only image files (JPEG, JPG, PNG, WEBP) are allowed!"),
    );
    return;
  }

  cb(null, true);
};

// Multer configuration
const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per file (reduced from 10MB)
    files: 46, // up to ten colours with four photos, one legacy cover and five gift photos
  },
  fileFilter,
});

// Export different upload configurations
export const uploadAvatar = upload.single("avatar");
export const uploadProduct = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "images", maxCount: 40 },
  { name: "giftImages", maxCount: 5 },
]);
export const uploadSingle = upload.single("image");
export const uploadLogo = upload.single("logo");
export const uploadNone = upload.none();

const bannerMultipart = multer({
  storage,
  fileFilter,
  limits: { fileSize: bannerMaxFileBytes, files: 3, fields: 18, fieldSize: 8192, parts: 22 },
}).fields([
  { name: "image", maxCount: 1 },
  ...bannerDevices.map((name) => ({ name, maxCount: 1 })),
]);

let bannerUploads = 0;
export const uploadBanner: RequestHandler = (req, res, next) => {
  if (bannerUploads >= 2) {
    res.status(503).json({ _status: false, _message: "Banner uploads are busy. Try again shortly." });
    return;
  }
  bannerUploads++;
  res.once("close", () => { bannerUploads--; });
  bannerMultipart(req, res, (error: unknown) => {
    if (!error) return next();
    const tooLarge = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 422).json({
      _status: false,
      _message: tooLarge ? "Each banner image must be 12 MB or smaller." : "Use one JPEG, PNG or WebP file per device.",
    });
  });
};
