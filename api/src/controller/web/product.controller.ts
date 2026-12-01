import type { Request, Response } from "express";
import Product from "../../models/product.js";
import Category from "../../models/category.js";
import SubCategory from "../../models/subCategory.js";
import cache from "../../lib/cache.js";
import { success, fail } from "../../utils/responses.js";
import { logger } from "../../lib/logger.js";

const PRODUCT_SELECT =
  "name slug images colorGalleries price image stock discount_price sku tags videoUrl giftImages colors category subCategory description variants estimated_delivery_time isNewArrival isBestSeller isPersonalized isGift rating reviewCount";

/**
 * Escape regex metacharacters so user search terms are treated literally.
 * Search uses regex $or (name/slug/description) instead of $text, which
 * requires a text index that may be missing on some databases.
 */
const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const POPULATE_CATEGORY = {
  path: "category",
  select: "name slug",
  match: { deletedAt: null, status: true },
} as const;

const POPULATE_SUBCATEGORY = {
  path: "subCategory",
  select: "name slug",
  match: { deletedAt: null, status: true },
} as const;

const POPULATE_COLORS = {
  path: "colors",
  select: "name code",
  match: { deletedAt: null, status: true },
  options: { sort: { order: -1 } },
} as const;


const PRODUCT_POPULATE = [
  POPULATE_CATEGORY,
  POPULATE_SUBCATEGORY,
  POPULATE_COLORS,
];

export const getOne = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { slug } = req.params;
    const product = await Product.findOne({
      slug,
      status: "active",
      deletedAt: null,
    })
      .select(PRODUCT_SELECT)
      .populate(PRODUCT_POPULATE)
      .lean();

    if (!product) return fail(res, "Product not found", 404);

    return success(res, product, "Product fetched successfully");
  } catch (err) {
    logger.error({ err }, "Failed to fetch product details");
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
    );
  }
};

export const getByCategory = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { categorySlug, subCategorySlug } = req.params;
    const {
      page = "1",
      limit = "20",
      sort = { order: -1, createdAt: -1 },
    } = req.query as {
      page?: string;
      limit?: string;
      sort?: Record<string, 1 | -1>;
    };

    const cappedLimit = Math.min(Number(limit), 100);
    const skip = (Number(page) - 1) * cappedLimit;

    const [category, subCategory] = await Promise.all([
      categorySlug
        ? Category.findOne({ slug: categorySlug }).select("_id").lean()
        : Promise.resolve(null),
      subCategorySlug
        ? SubCategory.findOne({ slug: subCategorySlug }).select("_id").lean()
        : Promise.resolve(null),
    ]);

    const filters: Record<string, unknown>[] = [];
    if (category) filters.push({ category: { $in: [category._id] } });
    if (subCategory)
      filters.push({ subCategory: { $in: [subCategory._id] } });

    if (filters.length === 0) {
      return success(res, [], "No Products Found", 200, {
        _pagination: { total: 0, page: 1, limit: 0, totalPages: 0 },
      });
    }

    const query = { $or: filters, deletedAt: null, status: "active" };

    const [products, total] = await Promise.all([
      Product.find(query)
        .populate(POPULATE_CATEGORY)
        .populate(POPULATE_SUBCATEGORY)
        .select(PRODUCT_SELECT)
        .sort(sort)
        .limit(cappedLimit)
        .skip(skip)
        .lean(),
      Product.countDocuments(query),
    ]);

    return success(res, products, "Products fetched successfully", 200, {
      _pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const getProductByFilter = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const q = req.query;

    const isNewArrival = q.isNewArrival === "true" ? true : undefined;
    const isBestSeller = q.isBestSeller === "true" ? true : undefined;

    const colorIds = typeof q.colorIds === "string" ? q.colorIds.split(",").filter(Boolean) : undefined;

    const categorySlug = q.categorySlug as string | undefined;
    const subCategorySlug = q.subCategorySlug as string | undefined;

    const priceFrom = q.priceFrom ? Number(q.priceFrom) : undefined;
    const priceTo = q.priceTo ? Number(q.priceTo) : undefined;
    const searchQuery = q.searchQuery as string | undefined;
    const limit = q.limit ? Number(q.limit) : 20;
    const page = q.page ? Number(q.page) : 1;

    const query: Record<string, unknown> = { deletedAt: null, status: "active" };

    if (searchQuery && searchQuery.trim() !== "") {
      const trimmedSearch = searchQuery.trim();

      const genderKeywords = {
        men: ["men", "man", "mans", "mens"],
        women: ["women", "woman", "womans", "womens"],
      };
      const stopWords = new Set([
        "for", "the", "a", "an", "and", "or", "of", "to", "in", "on", "with",
        "him", "her", "is", "it", "by", "men", "women", "man", "mans", "mens",
        "womans", "womens", "woman",
      ]);
      const allSearchWords = trimmedSearch.split(/\s+/);

      const genderSubCategoryIds: string[] = [];
      for (const word of allSearchWords) {
        const lowerWord = word.toLowerCase();
        if (genderKeywords.men.includes(lowerWord)) {
          const cacheKey = "subCategory_men";
          if (cache.has(cacheKey)) {
            const cachedIds = cache.get<string[]>(cacheKey);
            if (cachedIds) genderSubCategoryIds.push(...cachedIds);
          } else {
            const menSubCategories = await SubCategory.find({
              name: { $regex: "\\bmens\\b", $options: "i" },
              status: true,
              deletedAt: null,
            })
              .select("_id")
              .lean();
            const ids = menSubCategories.map((sc) => String(sc._id));
            cache.set(cacheKey, ids);
            genderSubCategoryIds.push(...ids);
          }
        }
        if (genderKeywords.women.includes(lowerWord)) {
          const cacheKey = "subCategory_women";
          if (cache.has(cacheKey)) {
            const cachedIds = cache.get<string[]>(cacheKey);
            if (cachedIds) genderSubCategoryIds.push(...cachedIds);
          } else {
            const womenSubCategories = await SubCategory.find({
              name: { $regex: "\\bwomens\\b", $options: "i" },
              status: true,
              deletedAt: null,
            })
              .select("_id")
              .lean();
            const ids = womenSubCategories.map((sc) => String(sc._id));
            cache.set(cacheKey, ids);
            genderSubCategoryIds.push(...ids);
          }
        }
      }

      if (genderSubCategoryIds.length > 0) {
        query.subCategory = { $in: genderSubCategoryIds };
      }

      const searchWords = allSearchWords.filter(
        (word) => word.length > 1 && !stopWords.has(word.toLowerCase()),
      );
      const effectiveSearchWords =
        searchWords.length > 0 ? searchWords : [trimmedSearch];

      // Regex search across name/slug/description — works without a text index
      const regexPatterns = effectiveSearchWords.map((word) => ({
        $or: [
          { name: { $regex: escapeRegex(word), $options: "i" } },
          { slug: { $regex: escapeRegex(word), $options: "i" } },
          { description: { $regex: escapeRegex(word), $options: "i" } },
        ],
      }));
      query.$or = regexPatterns.flatMap((p) => p.$or);
    }

    if (isNewArrival !== undefined) query.isNewArrival = isNewArrival;
    if (isBestSeller !== undefined) query.isBestSeller = isBestSeller;

    if (categorySlug || subCategorySlug) {
      const [cats, subCats] = await Promise.all([
        categorySlug
          ? Category.find({
              slug: Array.isArray(categorySlug)
                ? { $in: categorySlug }
                : categorySlug,
            })
              .select("_id")
              .lean()
          : Promise.resolve([]),
        subCategorySlug
          ? SubCategory.find({
              slug: Array.isArray(subCategorySlug)
                ? { $in: subCategorySlug }
                : subCategorySlug,
            })
              .select("_id")
              .lean()
          : Promise.resolve([]),
      ]);
      if (cats.length > 0) {
        query.category = { $in: cats.map((c) => c._id) };
      }
      if (subCats.length > 0) {
        query.subCategory = { $in: subCats.map((c) => c._id) };
      }
    }
    if (colorIds && colorIds.length > 0) query.colors = { $in: colorIds };
    if (priceFrom !== undefined && priceTo !== undefined) {
      query.discount_price = {
        $gte: Number(priceFrom),
        $lte: Number(priceTo),
      };
    } else if (priceFrom !== undefined) {
      query.discount_price = { $gte: Number(priceFrom) };
    } else if (priceTo !== undefined) {
      query.discount_price = { $lte: Number(priceTo) };
    }

    const cappedLimit = Math.min(Number(limit), 100);
    const skip = Math.max(0, (Number(page) - 1) * cappedLimit);

    const [total, products] = await Promise.all([
      Product.countDocuments(query),
      Product.find(query)
        .populate(PRODUCT_POPULATE)
        .select(PRODUCT_SELECT)
        .limit(cappedLimit)
        .skip(skip)
        .sort({ order: -1, createdAt: -1 })
        .lean(),
    ]);

    return success(res, products, "Products Found", 200, {
      _pagination: {
        total,
        page: Number(page),
        limit: cappedLimit,
        totalPages: Math.ceil(total / cappedLimit),
      },
    });
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const getAll = async (req: Request, res: Response): Promise<Response> => {
  try {
    // ?minimal=true — only slug + updatedAt, used by sitemap & generateStaticParams
    const minimal = req.query.minimal === "true";
    const products = await Product.find({ deletedAt: null, status: "active" })
      .select(minimal ? "slug updatedAt" : PRODUCT_SELECT)
      .sort({ order: -1, createdAt: -1 })
      .lean();
    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const relatedProducts = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const subCategoryIdsRaw = typeof req.query.subCategoryIds === "string" ? (req.query.subCategoryIds as string).split(",").filter(Boolean) : undefined;
    const subCategoryIds = subCategoryIdsRaw?.slice(0, 20);

    let products: Array<Record<string, unknown>> = [];

    if (
      products.length < 10 &&
      subCategoryIds &&
      subCategoryIds.length > 0
    ) {
      const remainingLimit = 10 - products.length;
      const existingProductIds = (
        products
      ).map((p) => p._id);

      const subCategoryProducts = await Product.find({
        subCategory: { $in: subCategoryIds },
        _id: { $nin: existingProductIds },
      })
        .limit(remainingLimit)
        .populate(PRODUCT_POPULATE)
        .select(PRODUCT_SELECT)
        .lean();

      products.push(...subCategoryProducts);
    }

    return success(res, products, "Related products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

const fetchFeaturedList = async (filter: Record<string, unknown>, limit: number) => {
  filter.deletedAt = null;
  filter.status = "active";
  return Product.find(filter)
    .populate(PRODUCT_POPULATE)
    .select(PRODUCT_SELECT)
    .sort({ order: -1, createdAt: -1 })
    .limit(limit)
    .lean();
};

export const newArrivals = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (cache.has("newArrivals")) {
      return success(res, cache.get("newArrivals"), "Products fetched successfully");
    }
    const products = await fetchFeaturedList({ isNewArrival: true }, 20);
    cache.set("newArrivals", products);
    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const trendingProducts = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (cache.has("trendingProducts")) {
      return success(res, cache.get("trendingProducts"), "Products fetched successfully");
    }
    const products = await fetchFeaturedList({ isBestSeller: true }, 20);
    cache.set("trendingProducts", products);
    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const bestSellers = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (cache.has("bestSellers")) {
      return success(res, cache.get("bestSellers"), "Products fetched successfully");
    }
    const products = await fetchFeaturedList({ isBestSeller: true }, 20);
    cache.set("bestSellers", products);
    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const featuredForFooter = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    if (cache.has("featuredForFooter")) {
      return success(res, cache.get("featuredForFooter"), "Products fetched successfully");
    }
    const products = await Product.find({
      isBestSeller: true,
      deletedAt: null,
      status: "active",
    })
      .populate("category", "name slug")
      .populate("subCategory", "name slug")
      .populate(POPULATE_COLORS)
      .select(
        PRODUCT_SELECT,
      )
      .sort({ order: -1, createdAt: -1 })
      .limit(2)
      .lean();

    cache.set("featuredForFooter", products);
    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const tabProducts = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const [newArrivals, bestSellers, gifts] = await Promise.all([
      fetchFeaturedList({ isNewArrival: true }, 4),
      fetchFeaturedList({ isBestSeller: true }, 4),
      fetchFeaturedList({ isGift: true }, 4),
    ]);
    return success(res, { newArrivals, bestSellers, gifts }, "Collections fetched successfully");
  } catch (err) {
    logger.error({ err }, "Failed to fetch curated collections");
    return fail(res, "Could not fetch collections", 500, {
      newArrivals: [], bestSellers: [], gifts: [],
    });
  }
};
export const getByIds = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { ids } = req.body as { ids?: string[] };

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return success(res, [], "No product IDs provided");
    }

    // Cap to 50 IDs to prevent abuse
    const cappedIds = ids.slice(0, 50);

    const products = await Product.find({
      _id: { $in: cappedIds },
      deletedAt: null,
      status: "active",
    })
      .populate(PRODUCT_POPULATE)
      .select(PRODUCT_SELECT)
      .lean();

    return success(res, products, "Products fetched successfully");
  } catch (err) {
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};

export const getBySearch = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { search, limit = "20" } = req.query as {
      search?: string;
      limit?: string;
    };
    const parsedLimit = Math.min(parseInt(limit, 10) || 20, 100);

    if (!search || search.trim() === "") {
      return success(res, [], "Search term is required");
    }

    const trimmedSearch = search.trim();
    // Remove very short tokens and common stop words so $text sees cleaner input
    const stopWords = new Set([
      "for", "the", "a", "an", "and", "or", "of", "to", "in", "on", "with",
      "him", "her", "is", "it", "by",
    ]);
    const cleanWords = trimmedSearch
      .split(/\s+/)
      .filter((word) => word.length > 1 && !stopWords.has(word.toLowerCase()));

    const searchWords = cleanWords.length > 0 ? cleanWords : [trimmedSearch];
    // Regex search across name/slug/description — works without a text index
    const regexPatterns = searchWords.map((word) => ({
      $or: [
        { name: { $regex: escapeRegex(word), $options: "i" } },
        { slug: { $regex: escapeRegex(word), $options: "i" } },
        { description: { $regex: escapeRegex(word), $options: "i" } },
      ],
    }));

    const products = await Product.find({
      $or: regexPatterns.flatMap((p) => p.$or),
      deletedAt: null,
      status: "active",
    })
      .populate(PRODUCT_POPULATE)
      .select(PRODUCT_SELECT)
      .sort({ order: -1, createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    return success(res, products, "Products fetched successfully");
  } catch (err) {
    logger.error({ err }, "Search error");
    return fail(
      res,
      err instanceof Error ? err.message : "Something went wrong",
      500,
      [],
    );
  }
};
