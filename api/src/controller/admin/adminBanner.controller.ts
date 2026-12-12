import { Types } from "mongoose";
import { bannerFailure, cleanupBannerKeys, refreshBanners, saveBanner } from "../../services/banner.service.js";
import { bannerAssetKeys } from "../../lib/bannerAssets.js";
import type { Request, Response } from "express";
import type { FilterQuery } from "mongoose";
import bannerModal from "../../models/banner.js";
import Product from "../../models/product.js";
import Category from "../../models/category.js";
import SubCategory from "../../models/subCategory.js";
import SubSubCategory from "../../models/subSubCategory.js";

const save = (create: boolean) => async (req: Request, res: Response) => {
  try {
    const { saved, revalidation } = await saveBanner(req.body,
      (req.files ?? {}) as Record<string, Express.Multer.File[]>,
      create ? undefined : String(req.params.id));
    res.status(create ? 201 : 200).json({
      _status: true,
      _message: revalidation.success ? "Banner saved." : revalidation.error,
      _data: { ...saved.toObject(), refreshRequired: !revalidation.success },
    });
  } catch (error) {
    const failure = bannerFailure(error);
    res.status(failure.status).json({ _status: false, _message: failure.message, _data: null });
  }
};

export const createBanner = save(true);
export const updateBanner = save(false);

export const getAllBanner = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    let pageValue = 1;
    let limitValue = 10;
    let skipValue: number;

    const andCondition: Record<string, unknown>[] = [];
    const orCondition: Record<string, unknown>[] = [];

    const isDeletedAt = req.body?.isDeletedAt ?? req.query?.isDeletedAt;
    if (isDeletedAt === "all") {
      // No deletedAt filter — show all
    } else if (isDeletedAt === "deleted") {
      andCondition.push({ deletedAt: { $ne: null } });
    } else {
      // Default: active (non-deleted) only
      andCondition.push({ deletedAt: null });
    }

    const filter: Record<string, unknown> = {};
    if (andCondition.length > 0) {
      filter.$and = andCondition;
    }

    if (req.body != undefined) {
      pageValue = Math.max(1, Math.min(1000, Math.floor(Number(req.body.page) || 1)));
      limitValue = Math.max(1, Math.min(100, Math.floor(Number(req.body.limit) || 10)));
      skipValue = (pageValue - 1) * limitValue;

      if (typeof req.body.description === "string") {
        const description = new RegExp(req.body.description.slice(0, 300).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        orCondition.push({ description } as Record<string, unknown>);
      }
      if (req.body.status != undefined) {
        andCondition.push({ status: req.body.status });
      }
    } else {
      skipValue = 0;
    }

    if (orCondition.length > 0) {
      filter.$or = orCondition;
    }

    const totalRecords = await bannerModal.countDocuments(filter as FilterQuery<typeof bannerModal>);
    const banner = await bannerModal
      .find(filter as FilterQuery<typeof bannerModal>)
      .sort({ order: "asc", _id: "desc" })
      .limit(limitValue)
      .skip(skipValue);

    res.status(200).json({
      _status: true,
      _message: "Banners Found",
      _data: banner,
      _total_pages: Math.ceil(totalRecords / limitValue),
      _total_records: totalRecords,
      _current_page: Number(pageValue),
    });
  } catch (error) {
    res.status(500).json({
      _status: false,
      _message: "Failed to fetch banners",
      _data: null,
    });
  }
};

export const deleteBanner = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) {
      res.status(404).json({ _status: false, _message: "Banner not found." });
      return;
    }
    const existing = await bannerModal.findById(id).lean();
    if (!existing) {
      res.status(404).json({ _status: false, _message: "Banner not found." });
      return;
    }
    const filter = { _id: existing._id, deletedAt: existing.deletedAt ?? null, updatedAt: existing.updatedAt ?? { $exists: false } };
    if (existing.deletedAt) {
      const deleted = await bannerModal.findOneAndDelete(filter).lean();
      if (!deleted) {
        res.status(409).json({ _status: false, _message: "The banner changed. Refresh before deleting." });
        return;
      }
      const revalidation = await refreshBanners();
      await cleanupBannerKeys(bannerAssetKeys(deleted), !revalidation.success);
    } else {
      const result = await bannerModal.updateOne(filter, { $set: { deletedAt: new Date() }, $inc: { __v: 1 } });
      if (!result.matchedCount) {
        res.status(409).json({ _status: false, _message: "The banner changed. Refresh before deleting." });
        return;
      }
      await refreshBanners();
    }
    res.json({ _status: true, _message: existing.deletedAt ? "Banner permanently deleted." : "Banner moved to trash.", _data: null });
  } catch (error) {
    const failure = bannerFailure(error);
    res.status(failure.status).json({ _status: false, _message: failure.message, _data: null });
  }
};

export const linkOptionsProducts = async (req: Request, res: Response): Promise<void> => {
  try {
    const search = (req.query.search as string) || "";
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Number(req.query.limit) || 20, 100);

    const filter: Record<string, unknown> = { deletedAt: null, status: true };
    if (search) {
      filter.$or = [
        { name: new RegExp(search, "i") },
        { slug: new RegExp(search, "i") },
      ];
    }

    const [total, products] = await Promise.all([
      Product.countDocuments(filter),
      Product.find(filter)
        .select("_id name slug")
        .sort({ name: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      _status: true,
      _data: products,
      _total_pages: Math.ceil(total / limit),
      _total_records: total,
    });
  } catch (err) {
    res.status(500).json({ _status: false, _message: "Failed to fetch products", _data: [] });
  }
};

export const linkOptionsCategories = async (_req: Request, res: Response): Promise<void> => {
  try {
    const categories = await Category.find({ deletedAt: null, status: true })
      .select("_id name slug")
      .sort({ name: 1 })
      .lean();

    res.json({ _status: true, _data: categories });
  } catch (err) {
    res.status(500).json({ _status: false, _message: "Failed to fetch categories", _data: [] });
  }
};

export const linkOptionsSubCategories = async (req: Request, res: Response): Promise<void> => {
  try {
    const categoryId = req.query.categoryId as string;
    const filter: Record<string, unknown> = { deletedAt: null, status: true };
    if (categoryId) filter.category = categoryId;

    const subCategories = await SubCategory.find(filter)
      .select("_id name slug category")
      .populate("category", "slug")
      .sort({ name: 1 })
      .lean();

    res.json({ _status: true, _data: subCategories });
  } catch (err) {
    res.status(500).json({ _status: false, _message: "Failed to fetch sub categories", _data: [] });
  }
};

export const linkOptionsSubSubCategories = async (req: Request, res: Response): Promise<void> => {
  try {
    const subCategoryId = req.query.subCategoryId as string;
    const filter: Record<string, unknown> = { deletedAt: null, status: true };
    if (subCategoryId) filter.subCategory = subCategoryId;

    const subSubCategories = await SubSubCategory.find(filter)
      .select("_id name slug subCategory")
      .populate({
        path: "subCategory",
        select: "slug category",
        populate: { path: "category", select: "slug" },
      })
      .sort({ name: 1 })
      .lean();

    res.json({ _status: true, _data: subSubCategories });
  } catch (err) {
    res.status(500).json({ _status: false, _message: "Failed to fetch sub sub categories", _data: [] });
  }
};

export const restore = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    if (typeof id !== "string" || !Types.ObjectId.isValid(id)) {
      res.status(400).json({ _status: false, _message: "Choose a valid banner.", _data: null });
      return;
    }
    const result = await bannerModal.updateOne(
      { _id: id, deletedAt: { $ne: null } },
      { $set: { deletedAt: null }, $inc: { __v: 1 } },
    );
    if (!result.matchedCount) {
      res.status(404).json({ _status: false, _message: "Deleted banner not found.", _data: null });
      return;
    }
    await refreshBanners();
    res.status(200).json({
      _status: true,
      _message: "Banner restored successfully",
      _data: null,
    });
  } catch (error) {
    res.status(500).json({
      _status: false,
      _message: "Failed to restore banner",
      _data: null,
    });
  }
};

export const changeStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const id = req.body?.id;
    if (typeof id !== "string" || !Types.ObjectId.isValid(id)) {
      res.status(400).json({ _status: false, _message: "Choose a valid banner.", _data: null });
      return;
    }
    const banner = await bannerModal.updateOne(
      { _id: id, deletedAt: null },
      [{ $set: { status: { $not: ["$status"] }, __v: { $add: [{ $ifNull: ["$__v", 0] }, 1] } } }],
    );
    if (!banner.matchedCount) {
      res.status(404).json({ _status: false, _message: "Banner not found.", _data: null });
      return;
    }
    await refreshBanners();
    res.status(200).json({
      _status: true,
      _message: "Status Changed Successfully",
      _data: banner,
    });
  } catch (error) {
    res.status(500).json({
      _status: false,
      _message: "Failed to change status",
      _data: null,
    });
  }
};
