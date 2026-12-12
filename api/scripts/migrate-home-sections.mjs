// Converts saved homepage sections to the five new section families.
// Dry run by default; add --apply to write.
//
//   node scripts/migrate-home-sections.mjs
//   node scripts/migrate-home-sections.mjs --apply
import "dotenv/config";
import mongoose from "mongoose";

const apply = process.argv.includes("--apply");
const url = process.env.NEW_DB_URL;
if (!url) throw new Error("NEW_DB_URL is not set");

function convert(section) {
  const config = section.config ?? {};

  switch (section.type) {
    case "banner":
      return {
        type: "banner-section",
        config: { ...config, mode: config.bannerMode || "slider" },
      };
    case "promo-banner":
      return {
        type: "banner-section",
        config: {
          ...config,
          mode: "single",
          selectedBannerIds: config.selectedBannerId ? [config.selectedBannerId] : [],
          image: config.bannerImage,
        },
      };
    case "round-categories":
    case "shop-by-category":
      return {
        type: "category-section",
        config: { ...config, layout: "slider", style: "medallion", source: "catalog", catalogLevel: "category" },
      };
    case "square-categories":
      return {
        type: "category-section",
        config: { ...config, layout: "slider", style: "tile", source: "catalog", catalogLevel: "category" },
      };
    case "category-grid":
      return {
        type: "category-section",
        config: {
          ...config,
          layout: "slider",
          style: "card",
          source: "custom",
          picked: config.categoryItems ?? [],
        },
      };
    case "product-slider":
      return {
        type: "product-section",
        config: { ...config, layout: "slider", source: config.productSource || "new-arrivals" },
      };
    case "product-grid":
      return {
        type: "product-section",
        config: { ...config, layout: "grid", source: config.productSource || "new-arrivals" },
      };
    case "products-tab":
      return {
        type: "product-section",
        config: { ...config, layout: "slider", source: config.searchTerms ? "search" : "new-arrivals" },
      };
    case "reels":
      return { type: "reels-section", config };
    default:
      return null;
  }
}

await mongoose.connect(url);
const db = mongoose.connection.db;
console.log("target db:", db.databaseName, "| host:", mongoose.connection.host);

const pages = await db.collection("homepages").find({}).toArray();
let changed = 0;

for (const page of pages) {
  const sections = (page.sections ?? []).map((section) => {
    const next = convert(section);
    if (!next) return section;
    changed += 1;
    return { ...section, ...next };
  });

  console.log(`page ${String(page._id)}: ${(page.sections ?? []).length} sections`);
  for (const section of sections) console.log("  -", section.order, section.type);

  if (apply && changed > 0) {
    await db
      .collection("homepages")
      .updateOne({ _id: page._id }, { $set: { sections, updatedAt: new Date() } });
  }
}

await mongoose.disconnect();
console.log(
  apply
    ? `applied: ${changed} section(s) converted`
    : `dry run: ${changed} section(s) would be converted. Re-run with --apply to save.`,
);
