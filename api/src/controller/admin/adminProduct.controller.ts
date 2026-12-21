import crypto from "crypto";
import { Types } from "mongoose";
import type { Request, Response } from "express";
import Product from "../../models/product.js";
import Category from "../../models/category.js";
import SubCategory from "../../models/subCategory.js";
import { logger } from "../../lib/logger.js";
import Color from "../../models/color.js";
import { uploadToR2, uploadMultipleToR2, deleteFromR2, getPublicUrlBase } from "../../lib/cloudflare.js";
import { generateUniqueSlug } from "../../lib/slugFunc.js";
import cache from "../../lib/cache.js";

const POPULATE_PRODUCT = [
  { path: "colors", select: "name code" },
  { path: "category", select: "name slug" },
  { path: "subCategory", select: "name slug" },
];

/**
 * Escape regex metacharacters so admin search terms are treated literally.
 * Search uses regex $or (name/description) instead of $text, which requires
 * a text index that may be missing on some databases.
 */
const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const invalidateProductCaches = (): void => {
  cache.del("newArrivals");
  cache.del("trendingProducts");
  cache.del("featuredForFooter");
  cache.del("tabProducts");
  cache.del("bestSellers");
};

interface ParsedVariant {
  _id?: string;
  name: string;
  quantity: number;
  price: number;
  mrp?: number | null;
  image?: string;
}

/**
 * Resolve a variant photo reference to a saved URL. Accepted references:
 * a saved product URL, `@main` (the uploaded main image), or `@upload:N`
 * (the Nth uploaded gallery file, same order as the colour galleries).
 */
function variantImageResolver(allowedUrls: string[], uploadedMain?: string, uploadedAdditional: string[] = []) {
  const urls = new Set(allowedUrls.filter(Boolean));
  return (ref: unknown): string => {
    if (ref == null || ref === "") return "";
    if (typeof ref === "object") {
      const row = ref as Record<string, unknown>;
      if (row.upload === "image" && uploadedMain) return uploadedMain;
      if (row.upload === "images" && Number.isInteger(row.index) && uploadedAdditional[Number(row.index)]) {
        return uploadedAdditional[Number(row.index)]!;
      }
      if (typeof row.url === "string" && urls.has(row.url)) return row.url;
      throw new Error("Choose the variant photo from this product's photos");
    }
    if (typeof ref !== "string") throw new Error("A variant photo is not valid");
    if (ref === "@main") {
      if (uploadedMain) return uploadedMain;
      throw new Error("The main photo for this variant was removed");
    }
    if (ref.startsWith("@upload:")) {
      const index = Number(ref.slice("@upload:".length));
      const url = uploadedAdditional[index];
      if (url) return url;
      throw new Error("A variant photo was removed");
    }
    if (urls.has(ref)) return ref;
    throw new Error("Choose the variant photo from this product's photos");
  };
}

/**
 * Parse the `variants` field coming from the admin form. The form sends it as
 * a JSON string (FormData has no nested arrays). Normalizes to a clean array
 * and validates each row. Throws on invalid input.
 */
const parseVariants = (
  raw: unknown,
  resolveImage: (ref: unknown) => string = (ref) => (typeof ref === "string" ? ref : ""),
  existingIds: ReadonlySet<string> = new Set(),
): ParsedVariant[] => {
  let arr: unknown;
  if (typeof raw === "string") {
    if (!raw.trim()) return [];
    try {
      arr = JSON.parse(raw);
    } catch {
      throw new Error("Variants must be valid JSON");
    }
  } else {
    arr = raw;
  }

  if (arr === undefined || arr === null) return [];
  if (!Array.isArray(arr)) {
    throw new Error("Variants must be an array");
  }

  const variants: ParsedVariant[] = [];
  const seenIds = new Set<string>();
  for (const item of arr) {
    const v = (item ?? {}) as Record<string, unknown>;
    const name = typeof v.name === "string" ? v.name.trim() : "";
    const quantity = Number(v.quantity);
    const price = Number(v.price);
    const mrp = v.mrp == null || v.mrp === "" ? null : Number(v.mrp);
    const id = v._id === undefined ? undefined : String(v._id).toLowerCase();
    if (id && (!Types.ObjectId.isValid(id) || !existingIds.has(id) || seenIds.has(id))) {
      throw new Error("A variant ID is invalid or duplicated; reload the product and try again");
    }
    if (id) seenIds.add(id);

    if (!name) {
      throw new Error("Every variant needs a name");
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error(`Variant "${name}" must have a quantity of at least 1`);
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error(`Variant "${name}" must have a price greater than 0`);
    }
    if (mrp !== null && (!Number.isFinite(mrp) || mrp < price)) {
      throw new Error(`Variant "${name}" MRP must be greater than or equal to its price`);
    }

    const image = v.image ? resolveImage(v.image) : "";
    variants.push({ ...(id ? { _id: id } : {}), name, quantity, price, mrp, image });
  }
  return variants;
};

const collectValidationMessages = (err: unknown): string[] => {
  const errObj = err as Record<string, unknown>;
  if (errObj?.errors) {
    const messages: string[] = [];
    const errors = errObj.errors as Record<string, { message: string }>;
    for (const msg in errors) {
      if (errors[msg]?.message) messages.push(errors[msg].message);
    }
    return messages;
  }
  return [
    errObj?.message as string ?? (err instanceof Error ? err.message : "Something went wrong"),
  ];
};

async function uploadGallery(files: Express.Multer.File[], name?: string) {
  const results = await uploadMultipleToR2(files, "products", name);
  if (results.some((result) => !result.success || !result.url)) {
    throw new Error("One or more images could not be uploaded");
  }
  return results.map((result) => result.url as string);
}

const PRODUCT_WRITE_FIELDS = new Set([
  "name", "description", "category", "subCategory", "colors", "code", "sku",
  "tags", "videoUrl", "price", "discount_price", "stock", "variants",
  "estimated_delivery_time", "status", "isPersonalized", "isGift",
  "isNewArrival", "isBestSeller", "order", "colorGalleries",
]);

function productInput(body: Record<string, unknown>): Record<string, unknown> {
  const input = Object.fromEntries(Object.entries(body).filter(([key]) => PRODUCT_WRITE_FIELDS.has(key)));
  if (typeof input.sku === "string") input.sku = input.sku.trim().replace(/^TOY-/i, "RAT-");
  return input;
}

export function colorGalleries(
  raw: unknown,
  colors: unknown,
  allowedImages: string[],
  uploadedMain?: string,
  uploadedAdditional: string[] = [],
) {
  let rows: unknown;
  try { rows = typeof raw === "string" ? JSON.parse(raw) : raw; }
  catch { throw new Error("Colour galleries must be valid JSON"); }
  if (!Array.isArray(rows)) throw new Error("Colour galleries must be an array");
  const selectedColors = new Set((Array.isArray(colors) ? colors : [colors]).map(String));
  const images = new Set(allowedImages);
  const seen = new Set<string>();
  return rows.map((row: Record<string, unknown>) => {
    const colorId = String(row?.colorId ?? "");
    if (!selectedColors.has(colorId) || seen.has(colorId) || !Array.isArray(row?.images)) {
      throw new Error("Invalid colour gallery");
    }
    seen.add(colorId);
    if (row.images.length > 4) throw new Error("Each colour supports up to four photos");
    const chosen = row.images.map((value: unknown) => {
      const ref = value as Record<string, unknown>;
      const url = typeof ref?.url === "string" ? ref.url
        : ref?.upload === "image" ? uploadedMain
        : ref?.upload === "images" && Number.isInteger(ref?.index)
          ? uploadedAdditional[Number(ref.index)] : undefined;
      if (!url || !images.has(url)) throw new Error("A colour photo is not part of this product");
      return url;
    });
    if (new Set(chosen).size !== chosen.length) throw new Error("Duplicate photo in colour gallery");
    return { colorId, images: chosen };
  }).filter((entry) => entry.images.length > 0);
}

export const create = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const productDoc = new Product();
    const updateData = productInput(request.body);
    let uploadedAdditional: string[] = [];

    const files = request.files as Express.Multer.File[] | undefined;
    const filesObj = files as unknown as Record<string, Express.Multer.File[]> | undefined;
    const productName = updateData.name as string | undefined;

    const [mainUpload, galleryUrls, giftUrls] = await Promise.all([
      filesObj?.image?.[0] ? uploadToR2(filesObj.image[0], "products", 85, productName) : Promise.resolve(null),
      filesObj?.images?.length ? uploadGallery(filesObj.images, productName) : Promise.resolve([]),
      filesObj?.giftImages?.length ? uploadGallery(filesObj.giftImages, productName) : Promise.resolve([]),
    ]);
    if (mainUpload && (!mainUpload.success || !mainUpload.url)) throw new Error("Failed to upload main image");
    const uploadedMain = mainUpload?.url;
    if (uploadedMain) updateData.image = uploadedMain;
    uploadedAdditional = galleryUrls;
    if (filesObj?.images?.length) updateData.images = galleryUrls;
    if (filesObj?.giftImages?.length) updateData.giftImages = giftUrls;

    const slug = await generateUniqueSlug(Product, updateData.name as string);
    updateData.slug = slug;

    // ── Auto-generate code if not provided ──
    if (!updateData.code) {
      updateData.code = crypto.randomUUID().replace(/-/g, "").substring(0, 6).toUpperCase();
    }

    // ── Auto-generate SKU if not provided ──
    if (!updateData.sku) {
      const now = new Date();
      const yymmdd = now.getFullYear().toString().slice(2) +
        String(now.getMonth() + 1).padStart(2, "0") +
        String(now.getDate()).padStart(2, "0");
      const random = crypto.randomUUID().replace(/-/g, "").substring(0, 8).toUpperCase();
      updateData.sku = `RAT-${yymmdd}-${random}`;
    }

    // ── Price & discount price mutual validation ──
    if ((!updateData.price) !== (!updateData.discount_price)) {
      throw new Error("Both price and discount price must be provided together");
    }

    // ── Price validation ──
    const priceVal = Number(updateData.price);
    if (!isNaN(priceVal) && priceVal <= 0) {
      throw new Error("Price must be greater than 0");
    }
    const discountVal = Number(updateData.discount_price);
    if (!isNaN(priceVal) && !isNaN(discountVal) && discountVal > priceVal) {
      throw new Error("Discount price must be less than or equal to the original price");
    }


    // ── Stock validation ──
    const stockVal = Number(updateData.stock);
    if (isNaN(stockVal) || stockVal < 0) {
      throw new Error("Stock cannot be negative");
    }

    // ── Variants validation ──
    if (updateData.variants !== undefined) {
      updateData.variants = parseVariants(
        updateData.variants,
        variantImageResolver(
          [String(updateData.image ?? ""), ...((updateData.images as string[] | undefined) ?? [])],
          uploadedMain,
          uploadedAdditional,
        ),
      );
    }


    // ── Required fields ──
    if (!updateData.category || (Array.isArray(updateData.category) && updateData.category.length === 0)) {
      throw new Error("At least one category is required");
    }

    if (!updateData.colors || (Array.isArray(updateData.colors) && updateData.colors.length === 0)) {
      throw new Error("At least one color is required");
    }

    if (updateData.colorGalleries !== undefined) {
      updateData.colorGalleries = colorGalleries(
        updateData.colorGalleries, updateData.colors,
        [String(updateData.image ?? ""), ...((updateData.images as string[] | undefined) ?? [])],
        uploadedMain, uploadedAdditional,
      );
      const galleries = updateData.colorGalleries as { images: string[] }[];
      if (galleries[0]?.images[0]) updateData.image = galleries[0].images[0];
    }

    if (updateData.category) {
      const categoryIds = Array.isArray(updateData.category)
        ? updateData.category
        : [updateData.category];
      for (const catId of categoryIds) {
        const categoryExists = await Category.findById(catId as string).select("_id").lean();
        if (!categoryExists) {
          throw new Error(`Category with ID ${catId} not found`);
        }
      }
    }

    if (updateData.subCategory) {
      const subCategoryIds = Array.isArray(updateData.subCategory)
        ? updateData.subCategory
        : [updateData.subCategory];
      for (const subCatId of subCategoryIds) {
        const subCategoryExists = await SubCategory.findById(subCatId as string).select("_id").lean();
        if (!subCategoryExists) {
          throw new Error(`SubCategory with ID ${subCatId} not found`);
        }
      }
    }


    if (updateData.colors) {
      const colorIds = Array.isArray(updateData.colors) ? updateData.colors : [updateData.colors];
      for (const colorId of colorIds) {
        const colorExists = await Color.findById(colorId as string).select("_id").lean();
        if (!colorExists) {
          throw new Error(`Color with ID ${colorId} not found`);
        }
      }
    }

    Object.assign(productDoc, updateData);
    const ress = await productDoc.save();
    invalidateProductCaches();response.status(200).json({ _status: true,
      _message: "Product created successfully",
      _data: ress,
    });
  } catch (err) {response.status(500).json({ _status: false,
      _message: collectValidationMessages(err),
      _data: [],
    });
  }
};

export const view = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const {
      categories,
      subCategories,
      minPrice,
      maxPrice,
      search,
      sort = "-createdAt",
      inStock,
      page: rawPage,
      limit: rawLimit,
    } = request.query as Record<string, string | undefined>;

    const page = Math.max(1, Number(request.body?.page ?? rawPage ?? 1));
    const limit = Math.min(Math.max(1, Number(request.body?.limit ?? rawLimit ?? 50)), 200);
    const skip = (page - 1) * limit;

    const isDeletedAt = (request.body?.isDeletedAt ?? request.query?.isDeletedAt) as string | undefined;

    const query: Record<string, unknown> = {};
    if (isDeletedAt === "all") {
      // no deletedAt filter — show everything
    } else if (isDeletedAt === "deleted") {
      query.deletedAt = { $ne: null };
    } else {
      query.deletedAt = null;
    }

    // Support search via request.body.name (used by admin panel bento grid picker)
    const searchOr: Record<string, unknown>[] = [];
    const pushSearch = (term: unknown): void => {
      const trimmed = typeof term === "string" ? term.trim() : "";
      if (!trimmed) return;
      const escaped = escapeRegex(trimmed);
      searchOr.push(
        { name: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
      );
    };
    pushSearch(request.body?.name);

    if (categories) {
      query.categories = Array.isArray(categories)
        ? { $in: categories }
        : categories;
    }
    if (subCategories) {
      query.subCategories = Array.isArray(subCategories)
        ? { $in: subCategories }
        : subCategories;
    }

    const priceQuery: Record<string, unknown> = {};
    if (minPrice || maxPrice) {
      if (minPrice) priceQuery.$gte = Number(minPrice);
      if (maxPrice) priceQuery.$lte = Number(maxPrice);
      query.price = priceQuery;
    }

    if (inStock === "true") {
      query.stock = { $gt: 0 };
    }

    if (search) {
      pushSearch(search);
    }
    if (searchOr.length > 0) {
      query.$or = searchOr;
    }

    const [total, products] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .select("name slug image images colorGalleries giftImages price discount_price stock status description code sku tags videoUrl estimated_delivery_time isNewArrival isBestSeller category subCategory colors createdAt order variants")
        .sort(sort as string)
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);response.status(200).json({ _status: true,
      _message: "Products fetched successfully",
      _data: products,
      _pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (_err) {response.status(500).json({ _status: false,
      _message: "Something went wrong",
      _data: [],
    });
  }
};

export const getOne = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const { id: rawId, slug } = request.params;
    const id = Array.isArray(rawId) ? rawId[0] ?? "" : rawId ?? "";

    let product = await Product.findById(id)
      .select("name slug image images colorGalleries giftImages category subCategory colors description sku tags videoUrl code price discount_price stock variants estimated_delivery_time status isPersonalized isGift isNewArrival isBestSeller rating reviewCount order createdAt updatedAt")
      .populate(POPULATE_PRODUCT).lean();

    if (!product && slug) {
      product = await Product.findOne({ slug })
        .select("name slug image images colorGalleries giftImages category subCategory colors description sku tags videoUrl code price discount_price stock variants estimated_delivery_time status isPersonalized isGift isNewArrival isBestSeller rating reviewCount order createdAt updatedAt")
        .populate(POPULATE_PRODUCT).lean();
    }

    if (!product) {
      response.status(404).json({
        _status: false,
        _message: "Product not found",
        _data: null,
      });
      return;
    }
response.status(200).json({ _status: true,
      _message: "Product fetched successfully",
      _data: product,
    });
  } catch (err) {
    response.status(500).json({
      _status: false,
      _message: "Something went wrong",
      _data: null,
    });
  }
};

export const update = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const { id } = request.params;
    const updateData = productInput(request.body);
    const asUrls = (value: unknown) => (Array.isArray(value) ? value : value ? [value] : []).filter((url): url is string => typeof url === "string");
    const removeImagesUrl = asUrls(request.body.removeImagesUrl);
    const removeGiftImagesUrl = asUrls(request.body.removeGiftImagesUrl);
    let uploadedAdditional: string[] = [];

    const existingProduct = await Product.findOne({ _id: id, deletedAt: null })
      .select("name image images colorGalleries giftImages videoUrl category subCategory slug price discount_price stock colors variants estimated_delivery_time")
      .lean();
    if (!existingProduct) {
      throw new Error("Product not found");
    }

    if (updateData.status === "active") {
      const product = { ...existingProduct, ...updateData };
      if (!(Number(product.price) > 0) || !(Number(product.discount_price) > 0) ||
          product.stock == null ||
          ![product.category, product.colors].every(value => Array.isArray(value) ? value.length > 0 : Boolean(value)) ||
          !String(product.estimated_delivery_time ?? "").trim()) {
        response.status(400).json({
          _status: false,
          _message: "Enter the price, selling price, stock, category, color and delivery estimate before activating this product.",
        });
        return;
      }
    }

    const filesObj = request.files as unknown as Record<string, Express.Multer.File[]> | undefined;
    const productName = existingProduct.name || (updateData.name as string | undefined);

    const [mainUpload, galleryUrls, giftUrls] = await Promise.all([
      filesObj?.image?.[0] ? uploadToR2(filesObj.image[0], "products", 80, productName) : Promise.resolve(null),
      filesObj?.images?.length ? uploadGallery(filesObj.images, productName) : Promise.resolve([]),
      filesObj?.giftImages?.length ? uploadGallery(filesObj.giftImages, productName) : Promise.resolve([]),
    ]);
    if (mainUpload && (!mainUpload.success || !mainUpload.url)) throw new Error("Failed to upload main image");
    const uploadedMain = mainUpload?.url;
    uploadedAdditional = galleryUrls;
    if (uploadedMain) updateData.image = uploadedMain;
    if (filesObj?.images?.length || removeImagesUrl.length) {
      updateData.images = [...(existingProduct.images ?? []).filter((url) => !removeImagesUrl.includes(url)), ...galleryUrls];
    }
    if (filesObj?.giftImages?.length || removeGiftImagesUrl.length) {
      updateData.giftImages = [...(existingProduct.giftImages ?? []).filter((url) => !removeGiftImagesUrl.includes(url)), ...giftUrls];
    }
    const finalColors = updateData.colors ?? existingProduct.colors;
    const finalImages = [
      String(updateData.image ?? existingProduct.image),
      ...((updateData.images as string[] | undefined) ?? existingProduct.images ?? []),
    ];
    updateData.colorGalleries = updateData.colorGalleries === undefined
      ? (existingProduct.colorGalleries ?? []).filter((entry) =>
          (Array.isArray(finalColors) ? finalColors : [finalColors]).some((color) => String(color) === String(entry.colorId)))
          .map((entry) => ({ colorId: entry.colorId, images: entry.images.filter((url) => finalImages.includes(url)) }))
          .filter((entry) => entry.images.length > 0)
      : colorGalleries(updateData.colorGalleries, finalColors, finalImages, uploadedMain, uploadedAdditional);
    const galleries = updateData.colorGalleries as { images: string[] }[];
    if (galleries[0]?.images[0]) updateData.image = galleries[0].images[0];

    // ── Price & discount price mutual validation (only if both fields were sent) ──
    const priceIncluded = updateData.price !== undefined;
    const discountIncluded = updateData.discount_price !== undefined;
    if (priceIncluded !== discountIncluded) {
      throw new Error("Both price and discount price must be provided together");
    }
    if (priceIncluded) {
      const priceVal = Number(updateData.price);
      if (!isNaN(priceVal) && priceVal <= 0) {
        throw new Error("Price must be greater than 0");
      }
      const discountVal = Number(updateData.discount_price);
      if (!isNaN(priceVal) && !isNaN(discountVal) && discountVal > priceVal) {
        throw new Error("Discount price must be less than or equal to the original price");
      }
    }


    // ── Stock validation (only if field was actually sent) ──
    if (updateData.stock !== undefined) {
      const stockVal = Number(updateData.stock);
      if (isNaN(stockVal) || stockVal < 0) {
        throw new Error("Stock cannot be negative");
      }
    }

    // ── Variants validation (only if field was actually sent) ──
    if (updateData.variants !== undefined) {
      updateData.variants = parseVariants(
        updateData.variants,
        variantImageResolver(finalImages, uploadedMain, uploadedAdditional),
        new Set((existingProduct.variants ?? []).map((variant) => String(variant._id))),
      );
    }


    if (updateData.name && updateData.name !== existingProduct.name) {
      const slug = await generateUniqueSlug(Product, updateData.name as string);
      updateData.slug = slug;
    }

    if (updateData.category) {
      const categoryIds = Array.isArray(updateData.category)
        ? updateData.category
        : [updateData.category];
      const existingCategoryIds: string[] = Array.isArray(existingProduct.category)
        ? (existingProduct.category as Array<{ toString(): string }>).map((c) =>
            c.toString(),
          )
        : [(existingProduct.category as { toString(): string }).toString()];

      const categoriesChanged =
        JSON.stringify(categoryIds.sort()) !==
        JSON.stringify(existingCategoryIds.sort());

      if (categoriesChanged) {
        for (const catId of categoryIds) {
          const categoryExists = await Category.findById(catId);
          if (!categoryExists) {
            throw new Error(`Category with ID ${catId} not found`);
          }
        }
      }
    }

    if (updateData.subCategory) {
      const subCategoryIds = Array.isArray(updateData.subCategory)
        ? updateData.subCategory
        : [updateData.subCategory];
      const existingSubCategoryIds: string[] = existingProduct.subCategory
        ? Array.isArray(existingProduct.subCategory)
          ? (existingProduct.subCategory as Array<{ toString(): string }>).map((s) =>
              s.toString(),
            )
          : [(existingProduct.subCategory as { toString(): string }).toString()]
        : [];

      const subCategoriesChanged =
        JSON.stringify(subCategoryIds.sort()) !==
        JSON.stringify(existingSubCategoryIds.sort());

      if (subCategoriesChanged) {
        for (const subCatId of subCategoryIds) {
          const subCategoryExists = await SubCategory.findById(subCatId);
          if (!subCategoryExists) {
            throw new Error(`SubCategory with ID ${subCatId} not found`);
          }
        }
      }
    }


    if (updateData.colors) {
      const colorIds = Array.isArray(updateData.colors)
        ? updateData.colors
        : [updateData.colors];
      if (colorIds.length === 0) {
        throw new Error("At least one color is required");
      }
      const existingColorIds: string[] = existingProduct.colors
        ? Array.isArray(existingProduct.colors)
          ? (existingProduct.colors as Array<{ toString(): string }>).map((c) => c.toString())
          : [(existingProduct.colors as { toString(): string }).toString()]
        : [];

      const colorsChanged =
        JSON.stringify(colorIds.sort()) !==
        JSON.stringify(existingColorIds.sort());

      if (colorsChanged) {
        for (const colorId of colorIds) {
          const colorExists = await Color.findById(colorId);
          if (!colorExists) {
            throw new Error(`Color with ID ${colorId} not found`);
          }
        }
      }
    }

    const updatedProduct = await Product.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    });
    const r2PublicBase = getPublicUrlBase();

    const allRemoveUrls = [
      ...(existingProduct.images ?? []).filter((url) => removeImagesUrl.includes(url)),
      ...(existingProduct.giftImages ?? []).filter((url) => removeGiftImagesUrl.includes(url)),
    ];
    if (allRemoveUrls.length > 0) {
      for (const imageUrl of allRemoveUrls) {
        if (typeof imageUrl === "string" && imageUrl.startsWith(r2PublicBase)) {
          const fileName = imageUrl.slice(r2PublicBase.length);
          deleteFromR2(fileName).catch((err) =>
            logger.error({ err, fileName }, "Failed to delete R2 image"),
          );
        }
      }
    }

    invalidateProductCaches();response.status(200).json({ _status: true,
      _message: "Product updated successfully",
      _data: updatedProduct,
    });
  } catch (err) {response.status(500).json({ _status: false,
      _message: collectValidationMessages(err),
      _data: null,
    });
  }
};

export const destroy = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    // Try soft-delete first (covers the common case in 1 query instead of 2)
    const softDeleted = await Product.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { deletedAt: new Date() },
      { new: true, projection: { _id: 1 } },
    );

    if (softDeleted) {
      invalidateProductCaches();res.status(200).json({ _status: true,
        _message: "Product deleted successfully",
        _data: null,
      });
      return;
    }

    // Product not found or already soft-deleted → try permanent delete
    const deleted = await Product.findByIdAndDelete(id);
    if (!deleted) {res.status(500).json({ _status: false,
        _message: "Product not found",
        _data: null,
      });
      return;
    }
    invalidateProductCaches();
    res.send({
      _status: true,
      _message: "Product permanently deleted",
      _data: null,
    });
  } catch (err) {
    res.send({
      _status: false,
      _message: "Something went wrong",
      _data: null,
    });
  }
};

export const restore = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!id) {
      res.status(400).json({ _status: false, _message: "Product ID is required", _data: null });
      return;
    }
    const product = await Product.findByIdAndUpdate(
      id,
      { $set: { deletedAt: null } },
      { new: true, projection: { _id: 1 } },
    );
    if (!product) {
      res.status(404).json({ _status: false, _message: "Product not found", _data: null });
      return;
    }
    invalidateProductCaches();
    res.status(200).json({
      _status: true,
      _message: "Product restored successfully",
      _data: null,
    });
  } catch (err) {
    logger.error(err, "Failed to restore product");
    res.status(500).json({
      _status: false,
      _message: "Failed to restore product",
      _data: null,
    });
  }
};

export const changeStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const product = await Product.findById(id);
    if (!product) {
      res.status(404).json({
        _status: false,
        _message: "Product not found",
        _data: null,
      });
      return;
    }

    // Cycle through: active → inactive → draft → active
    // Also handles backward-compat with old boolean values (true→active, false→inactive)
    const statusCycle: Array<"active" | "inactive" | "draft"> = ["active", "inactive", "draft"];
    const currentRaw: unknown = product.status;
    const normalized: "active" | "inactive" | "draft" =
      currentRaw === true ? "active" :
      currentRaw === false ? "inactive" :
      typeof currentRaw === "string"
        ? (currentRaw as "active" | "inactive" | "draft")
        : "draft";
    const currentIndex = statusCycle.indexOf(normalized);
    product.status = statusCycle[(currentIndex + 1) % 3]!;
    await product.save();

    invalidateProductCaches();
    res.status(200).json({
      _status: true,
      _message: "Product status changed successfully",
      _data: product,
    });
  } catch (err) {
    res.status(500).json({
      _status: false,
      _message: "Internal Server Error",
      _data: null,
    });
  }
};

export const getByCategory = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const { categoryId, subCategoryId } = request.params;
    const {
      page = "1",
      limit = "20",
      sort = "-createdAt",
    } = request.query as Record<string, string>;

    const cappedLimit = Math.min(Number(limit), 100);

    const categoryIds = Array.isArray(categoryId) ? categoryId : [categoryId];
    const subCategoryIds = Array.isArray(subCategoryId)
      ? subCategoryId
      : [subCategoryId];

    const skip = (Number(page) - 1) * Number(limit);

    const products = await Product.find({
      $or: [
        { category: { $in: categoryIds } },
        { subCategory: { $in: subCategoryIds } },
      ],
    })
      .populate(POPULATE_PRODUCT)
      .select("name slug image images colorGalleries giftImages price discount_price stock status sku tags videoUrl category subCategory colors order createdAt variants")
      .sort(sort)
      .limit(cappedLimit)
      .skip(skip)
      .lean();

    const total = await Product.countDocuments({
      category: { $in: categoryIds },
    });
response.status(200).json({ _status: true,
      _message: "Products fetched successfully",
      _data: products,
      _pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {response.status(500).json({ _status: false,
      _message: "Something went wrong",
      _data: [],
    });
  }
};

export const getProductByFilter = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const {
      limit = 10,
      isNewArrival,
      isBestSeller,
      category,
      subCategory,
    } = request.body as Record<string, unknown>;

    const query: Record<string, unknown> = {};

    if (isNewArrival !== undefined) query.isNewArrival = isNewArrival;
    if (isBestSeller !== undefined) query.isBestSeller = isBestSeller;

    if (category) {
      query.category = Array.isArray(category) ? { $in: category } : category;
    }
    if (subCategory) {
      query.subCategory = Array.isArray(subCategory)
        ? { $in: subCategory }
        : subCategory;
    }

    const products = await Product.find(query)
      .populate(POPULATE_PRODUCT)
      .select("name slug image images colorGalleries giftImages price discount_price stock sku tags videoUrl category subCategory colors variants")
      .limit(Math.min(Number(limit), 100))
      .sort("-createdAt")
      .lean();
response.status(200).json({ _status: true,
      _message: "Filtered products fetched successfully",
      _data: products,
    });
  } catch (err) {response.status(500).json({ _status: false,
      _message: "Something went wrong",
      _data: [],
    });
  }
};

export const updateStock = async (
  request: Request,
  response: Response,
): Promise<void> => {
  try {
    const { id, stock } = request.body as { id?: string; stock?: unknown };
    const stockVal = Number(stock);
    if (isNaN(stockVal) || stockVal < 0) {
      throw new Error("Stock cannot be negative");
    }
    const product = await Product.findByIdAndUpdate(
      id,
      { stock: stockVal },
      { new: true, runValidators: true },
    );
    if (!product) {
      throw new Error("Product not found");
    }response.status(200).json({ _status: true,
      _message: "Stock updated successfully",
      _data: product,
    });
  } catch (err) {response.status(500).json({ _status: false,
      _message: "Something went wrong",
      _data: null,
    });
  }
};
