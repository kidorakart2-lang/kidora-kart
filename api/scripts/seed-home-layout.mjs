// Seeds the default home layout into the homepage document of the database
// in api/.env. Dry run by default; add --confirm to write.
//
//   node scripts/seed-home-layout.mjs            (prints the plan only)
//   node scripts/seed-home-layout.mjs --confirm  (writes it)
import "dotenv/config";
import mongoose from "mongoose";

const confirm = process.argv.includes("--confirm");
const url = process.env.NEW_DB_URL;
if (!url) throw new Error("NEW_DB_URL is not set");

const { ObjectId } = mongoose.mongo;

const CATEGORY_RAILS = [
  { slug: "necklace", heading: "Necklace" },
  { slug: "earrings", heading: "Earrings" },
  { slug: "bracelet", heading: "Bracelet" },
  { slug: "ring", heading: "Ring" },
];

const sections = [
  { type: "round-categories", config: {} },
  { type: "banner", config: { bannerMode: "slider" } },
  ...CATEGORY_RAILS.slice(0, 2).map(({ slug, heading }) => ({
    type: "product-slider",
    config: { heading, categorySlug: slug, limit: "12" },
  })),
  { type: "shop-by-price", config: {} },
  ...CATEGORY_RAILS.slice(2).map(({ slug, heading }) => ({
    type: "product-slider",
    config: { heading, categorySlug: slug, limit: "12" },
  })),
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

let categoryQuery = "";
const categories = await db.collection("categories").find({}).project({ slug: 1 }).toArray();
const slugs = new Set(categories.map((c) => c.slug));
const missing = CATEGORY_RAILS.filter((r) => !slugs.has(r.slug)).map((r) => r.slug);
if (missing.length) console.log("warning — no category with these slugs:", missing.join(", "));

await mongoose.disconnect();
console.log("done");
