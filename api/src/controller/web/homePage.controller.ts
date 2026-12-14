import type { Request, Response } from "express";
import homePage from "../../models/homePage.js";
import { success, fail } from "../../utils/responses.js";

export const homePageController = async (
  _req: Request,
  res: Response,
): Promise<Response> => {
  try {
    // Next.js caches this metadata. Read MongoDB here so another API instance
    // cannot repopulate the storefront with a stale process-local layout.
    res.setHeader("Cache-Control", "no-store");
    const page = await homePage.findOne()
      .select("-createdAt -updatedAt -deletedAt")
      .lean();
    if (!page) {
      return success(res, { sections: [], version: 1 }, "Home page fetched");
    }

    return success(res, page, "Home page fetched");
  } catch (error) {
    return fail(
      res,
      "Server error",
      500,
    );
  }
};
