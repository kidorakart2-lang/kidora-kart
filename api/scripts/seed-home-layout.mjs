// Seeds a full home layout with every section type into the homepage document
// of the database in api/.env. Dry run by default; add --confirm to write.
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

/** Public Instagram links used until the admin adds real reels. */
const REEL_LINKS = [
  "https://www.instagram.com/reels/",
  "https://www.instagram.com/reels/",
  "https://www.instagram.com/reels/",
];

async function buildSections() {
  // Real pictures from the catalogue keep the preview close to production.
  let pictures = [];
  let bannerPictures = [];
  if (confirm) {
    await mongoose.connect(url);
    const db = mongoose.connection.db;
    const products = await db.collection("products")
      .find({ image: { $type: "string", $ne: "" } })
      .project({ image: 1, images: 1 })
      .limit(12)
      .toArray();
    pictures = products.map((p) => p.images?.[0] || p.image).filter(Boolean);
    const banners = await db.collection("banners")
      .find({ image: { $type: "string", $ne: "" } })
      .project({ image: 1 })
      .limit(4)
      .toArray();
    bannerPictures = banners.map((b) => b.image).filter(Boolean);
  }

  const picture = (index) => pictures[index % Math.max(pictures.length, 1)] ?? "";
  const bannerPicture = (index) => bannerPictures[index % Math.max(bannerPictures.length, 1)] ?? "";

  return [
    { type: "banner-section", config: { mode: "slider" } },
    { type: "marquee", config: {} },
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
    {
      type: "image-section",
      config: {
        image: picture(0),
        alt: "Signature Ratnavya jewellery",
        eyebrow: "The statement piece",
        heading: "Made to be noticed",
        caption: "One frame, one mood. Our latest editorial look.",
        href: "/category/shop-by-category",
        linkLabel: "Discover the edit",
      },
    },
    { type: "product-section", config: { heading: "Necklaces", eyebrow: "Ratnavya edit", layout: "slider", source: "category", categorySlug: "necklaces", limit: "12" } },
    {
      type: "category-section",
      config: {
        heading: "Shop the collections",
        eyebrow: "Explore",
        layout: "grid",
        style: "tile",
        source: "catalog",
        catalogLevel: "subcategory",
      },
    },
    { type: "product-section", config: { heading: "New arrivals", eyebrow: "Just in", layout: "grid", source: "new-arrivals", limit: "10" } },
    {
      type: "reels-section",
      config: {
        heading: "See it in motion",
        eyebrow: "Ratnavya reels",
        items: [
          { poster: picture(1), href: REEL_LINKS[0], title: "The everyday edit on the move" },
          { poster: picture(2), href: REEL_LINKS[1], title: "How to layer our chains" },
          { poster: picture(3), href: REEL_LINKS[2], title: "A closer look at the finishing" },
        ],
      },
    },
    {
      type: "shop-by-price",
      config: {
        heading: "Shop by Price",
        ranges: [
          { label: "Under ₹199", min: 0, max: 199 },
          { label: "₹200 - ₹499", min: 200, max: 499 },
          { label: "₹500 - ₹799", min: 500, max: 799 },
          { label: "₹800 - ₹1,499", min: 800, max: 1499 },
        ],
      },
    },
    {
      type: "bento-grid",
      config: {
        heading: "Curated for you",
        layout: "featured-large",
        cells: [
          { image: picture(4), title: "The statement edit", subtitle: "Pieces that start conversations", linkType: "category", linkTarget: "necklaces" },
          { image: picture(5), title: "Everyday gold", subtitle: "Light, daily-wear favourites", linkType: "category", linkTarget: "earrings" },
          { image: picture(6), title: "Gifting edit", subtitle: "Small boxes, big moments", linkType: "category", linkTarget: "bangles-bracelets" },
        ],
      },
    },
    { type: "why-choose-us", config: {} },
    {
      type: "video",
      config: {
        heading: "The craft behind every piece",
        subtitle: "A short look inside the studio.",
        buttonText: "Shop the collection",
        buttonUrl: "/category/shop-by-category",
      },
    },
    { type: "about-story", config: {} },
    { type: "signature-edit", config: {} },
    { type: "testimonial", config: {} },
    { type: "custom", config: { html: "<div class=\"section-container py-8 text-center\"><p class=\"eyebrow\">Custom block</p><h2 class=\"display-heading mt-3 text-3xl\">Any HTML you add appears here.</h2></div>" } },
    { type: "closing-cta", config: {} },
    { type: "banner-section", config: { mode: "single", image: bannerPicture(0) } },
  ];
}

const rawSections = await buildSections();
const sections = rawSections.map((section, order) => ({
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

const db = mongoose.connection.db;

let categoriesQuery = "";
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
