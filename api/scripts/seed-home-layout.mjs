// Seeds the default home layout into the homepage document of the database in
// api/.env. Dry run by default; add --confirm to write.
//
//   node scripts/seed-home-layout.mjs            (prints the plan only)
//   node scripts/seed-home-layout.mjs --confirm  (writes it)
import "dotenv/config";
import mongoose from "mongoose";

const confirm = process.argv.includes("--confirm");
const url = process.env.NEW_DB_URL;
if (!url) throw new Error("NEW_DB_URL is not set");

const { ObjectId } = mongoose.mongo;

/** Rails are built from the categories that exist, in menu order. */
const RAILS = ["necklaces", "earrings", "bangles-bracelets", "chains"];

const sections = [
  {
    type: "category-section",
    config: {
      heading: "Find your everyday forever",
      eyebrow: "Shop by category",
      layout: "slider",
      style: "medallion",
      source: "catalog",
      catalogLevel: "category",
    },
  },
  { type: "banner-section", config: { mode: "slider" } },
  { type: "product-section", config: { heading: "Necklaces", eyebrow: "Ratnavya edit", layout: "slider", source: "category", categorySlug: "necklaces", limit: "12" } },
  { type: "product-section", config: { heading: "Earrings", eyebrow: "Ratnavya edit", layout: "slider", source: "category", categorySlug: "earrings", limit: "12" } },
  { type: "shop-by-price", config: { heading: "Shop by Price", ranges: [
      { label: "Under ₹199", min: 0, max: 199 },
      { label: "₹200 - ₹499", min: 200, max: 499 },
      { label: "₹500 - ₹799", min: 500, max: 799 },
      { label: "₹800 - ₹1,499", min: 800, max: 1499 },
    ] } },
  { type: "product-section", config: { heading: "Bangles & Bracelets", eyebrow: "Ratnavya edit", layout: "slider", source: "category", categorySlug: "bangles-bracelets", limit: "12" } },
  { type: "product-section", config: { heading: "Chains", eyebrow: "Ratnavya edit", layout: "slider", source: "category", categorySlug: "chains", limit: "12" } },
  { type: "why-choose-us", config: {} },
  { type: "testimonial", config: {} },
  { type: "closing-cta", config: {} },
].map((section, order) => ({
  _id: new ObjectId(),
  schemaVersion: 1,
  ...section,
  order,
}));

console.log("target db:", url.replace(/\/\/[^@]*@/, "//***@").replace(/\?.*$/, ""));
console.log("sections:", sections.map((s, i) => `${i}. ${s.type}`).join(", "));

if (!confirm) {
  console.log("dry run — nothing written. Re-run with --confirm to save.");
  process.exit(0);
}

await mongoose.connect(url);
const db = mongoose.connection.db;

let categoryQuery = "";
const categories = await db.collection("categories").find({}).project({ slug: 1 }).toArray();
const slugs = new Set(categories.map((c) => c.slug));
const missing = RAILS.filter((slug) => !slugs.has(slug));
if (missing.length) console.log("warning — no category with these slugs:", missing.join(", "));

const existing = await db.collection("homepages").findOne({});
if (existing) {
  await db
    .collection("homepages")
    .updateOne({ _id: existing._id }, { $set: { sections, version: 1, updatedAt: new Date() } });
  console.log("updated homepage", String(existing._id));
} else {
  const res = await db.collection("homepages").insertOne({
    sections,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  console.log("created homepage", String(res.insertedId));
}

await mongoose.disconnect();
console.log("done");
