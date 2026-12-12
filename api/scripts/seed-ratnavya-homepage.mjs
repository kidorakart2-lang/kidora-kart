// Writes legacy section types (product-grid, shop-by-category, ...). The
// storefront still renders them. After running this script, run
// `node api/scripts/migrate-home-sections.mjs --apply` to convert the page to
// the five new section families. See docs/homepage-sections-restructure-plan.md.
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createGunzip } from "node:zlib";
import { MongoClient, ObjectId } from "mongodb";

const root = fileURLToPath(new URL("../../", import.meta.url));
const args = process.argv.slice(2);
const production = args.includes("--production");
const apply = args.includes("--apply");
const restoreEditorial = args.includes("--restore-editorial");
const backupArg = args.find((arg) => arg.startsWith("--backup="))?.slice("--backup=".length);
if (args.some((arg) => !["--production", "--apply", "--restore-editorial"].includes(arg) && !arg.startsWith("--backup="))) {
  throw new Error("Usage: pnpm seed:homepage [--production] [--apply --backup=backups/mongodb/<archive>]");
}

const envText = await readFile(resolve(root, "api", ".env"), "utf8");
const productionLines = envText.split(/\r?\n/).filter((line) => /^\s*#\s*NEW_DB_URL\s*=/.test(line));
if (production && productionLines.length !== 1) {
  throw new Error("Expected exactly one commented production NEW_DB_URL in api/.env");
}
const uri = production
  ? parseEnv(productionLines[0].replace(/^\s*#\s*/, "")).NEW_DB_URL
  : parseEnv(envText).NEW_DB_URL;
if (!uri) throw new Error("NEW_DB_URL is missing");
const dbName = decodeURIComponent(new URL(uri).pathname.slice(1));
if (!/^[\w-]+$/.test(dbName)) throw new Error("MongoDB URI must name one database");

if (apply) {
  if (!backupArg) throw new Error("Apply requires --backup=path/to/a fresh MongoDB archive");
  const backupPath = resolve(root, backupArg);
  const info = await stat(backupPath);
  if (!info.isFile() || !info.size || !basename(backupPath).startsWith(production ? "production-" : "configured-")) {
    throw new Error("Use a nonempty backup archive matching the selected environment");
  }
  if (Date.now() - info.mtimeMs > 24 * 60 * 60 * 1000) throw new Error("Create a fresh backup before applying");
  let uncompressedBytes = 0;
  for await (const chunk of createReadStream(backupPath).pipe(createGunzip())) uncompressedBytes += chunk.length;
  if (!uncompressedBytes) throw new Error("Backup archive failed gzip validation");
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
try {
  await client.connect();
  const db = client.db(dbName);
  const products = db.collection("products");
  const banners = await db.collection("banners")
    .find({ status: true, deletedAt: null }, { projection: { image: 1 } })
    .sort({ order: 1, _id: -1 }).toArray();
  if (!banners.length || !banners[0].image) {
    throw new Error("No active homepage banner is available; publish a valid banner before seeding the homepage");
  }

  const categories = await db.collection("categories")
    .find({ status: { $ne: false }, deletedAt: null, image: { $type: "string", $ne: "" } }, {
      projection: { name: 1, image: 1, slug: 1 },
    })
    .sort({ order: 1, _id: -1 }).limit(4).toArray();
  const featuredProducts = await products.find({
    status: "active", deletedAt: null, image: { $type: "string", $ne: "" },
  }, { projection: { name: 1, image: 1, slug: 1, sku: 1 } })
    .sort({ isBestSeller: -1, isNewArrival: -1, createdAt: -1 }).limit(4).toArray();

  let sections = [
    {
      _id: new ObjectId(), schemaVersion: 1, type: "banner",
      config: { selectedBannerIds: [String(banners[0]._id)], bannerMode: "single" }, order: 0,
    },
    { _id: new ObjectId(), schemaVersion: 1, type: "marquee", config: {}, order: 1 },
    { _id: new ObjectId(), schemaVersion: 1, type: "shop-by-category", config: {}, order: 2 },
    { _id: new ObjectId(), schemaVersion: 1, type: "about-story", config: {}, order: 3 },
  ];
  if (categories.length) {
    sections.push({
      _id: new ObjectId(), schemaVersion: 1, type: "category-grid",
      config: {
        heading: "Collections for Every Moment", categorySourceType: "category",
        categorySelectedIds: categories.map((item) => String(item._id)),
        categoryItems: categories.map(({ _id, name, image, slug }) => ({ _id: String(_id), name, image, slug })),
      }, order: 4,
    });
  }
  sections.push({
    _id: new ObjectId(), schemaVersion: 1, type: "product-grid",
    config: { heading: "Just Landed", productSource: "new-arrivals", limit: "8" }, order: 5,
  });
  if (featuredProducts.length >= 3) {
    sections.push({
      _id: new ObjectId(), schemaVersion: 1, type: "bento-grid",
      config: {
        heading: "The Ratnavya Edit", layout: "featured-large",
        cells: featuredProducts.slice(0, 3).map((product) => ({
          image: product.image, title: product.name, subtitle: "Explore the edit",
          linkType: "product", linkTarget: product.slug, sourceType: "product", sourceId: String(product._id),
        })),
      }, order: 6,
    });
  }
  sections.push(
    {
      _id: new ObjectId(), schemaVersion: 1, type: "product-grid",
      config: { heading: "Bestselling Pieces", productSource: "best-sellers", limit: "8" }, order: 7,
    },
    {
      _id: new ObjectId(), schemaVersion: 1, type: "signature-edit",
      config: {}, order: 8,
    },
    {
      _id: new ObjectId(), schemaVersion: 1, type: "shop-by-price",
      config: {
        heading: "A Little Luxury at Every Price",
        ranges: [
          { label: "Under ₹999", min: 0, max: 999 },
          { label: "₹1,000–₹1,999", min: 1000, max: 1999 },
          { label: "₹2,000–₹2,999", min: 2000, max: 2999 },
          { label: "₹3,000 and above", min: 3000, max: 100000 },
        ],
      }, order: 9,
    },
    { _id: new ObjectId(), schemaVersion: 1, type: "why-choose-us", config: {}, order: 10 },
    { _id: new ObjectId(), schemaVersion: 1, type: "testimonial", config: {}, order: 11 },
    { _id: new ObjectId(), schemaVersion: 1, type: "closing-cta", config: {}, order: 12 },
  );

  sections.push({ _id: new ObjectId(), schemaVersion: 1, type: "products-tab",
    config: { heading: "Shop by Style", searchTerms: "earrings,necklaces,bangles,chains,pendants,rings" }, order: 0 });
  const rank = (section) => {
    if (section.type === "product-grid") return section.config.productSource === "best-sellers" ? 4 : 8;
    return ({ banner: 0, marquee: 1, "shop-by-category": 2, "about-story": 3, "signature-edit": 5,
      "why-choose-us": 6, "category-grid": 7, "bento-grid": 9, "products-tab": 10,
      "shop-by-price": 11, testimonial: 12, "closing-cta": 13 })[section.type] ?? 14;
  };
  sections.sort((a, b) => rank(a) - rank(b));
  sections = sections.map((section, order) => ({ ...section, order }));

  const legacySkus = await products.find({ sku: /^TOY-/i }, { projection: { _id: 1, sku: 1 } }).toArray();
  const skuMigrations = legacySkus.map(({ _id, sku }) => ({ _id, oldSku: sku, newSku: sku.replace(/^TOY-/i, "RAT-") }));
  const targets = [...new Set(skuMigrations.map(({ newSku }) => newSku))];
  const existingTargets = await products.find({ sku: { $in: targets } }, { projection: { sku: 1 } }).toArray();
  const targetSet = new Set(existingTargets.map((row) => row.sku));
  const collisions = skuMigrations.filter(({ newSku }) => targetSet.has(newSku)).length;
  if (apply && collisions) throw new Error(`SKU update stopped: ${collisions} RAT- SKU collision(s) require manual review`);

  const currentHomePage = await db.collection("homepages").findOne({}, { projection: { sections: 1, version: 1 } });
  if (restoreEditorial && currentHomePage?.sections?.length) {
    // Preserve admin selections, order and hidden states while restoring the
    // established Ratnavya components omitted by the first dynamic seed.
    sections = currentHomePage.sections.map((section) => ({ ...section,
      type: section.type === "product-slider" ? "product-grid" : section.type,
    }));
    const insertAfter = (type, afterType) => {
      if (sections.some((section) => section.type === type)) return;
      const index = sections.findLastIndex((section) => section.type === afterType);
      sections.splice(index >= 0 ? index + 1 : sections.length, 0,
        { _id: new ObjectId(), schemaVersion: 1, type, config: {}, order: 0 });
    };
    insertAfter("marquee", "banner");
    insertAfter("shop-by-category", "marquee");
    insertAfter("about-story", "shop-by-category");
    insertAfter("signature-edit", "products-tab");
    if (!sections.some((section) => section.type === "closing-cta")) {
      sections.push({ _id: new ObjectId(), schemaVersion: 1, type: "closing-cta", config: {}, order: 0 });
    }
    sections = sections.map((section, order) => ({ ...section, order }));
  }
  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run", database: dbName, restoreEditorial,
    previousHomepageSections: currentHomePage?.sections?.length ?? 0,
    seededHomepageSections: sections.map(({ type }) => type),
    activeBannersAvailable: banners.length, categoriesUsed: categories.length,
    productsUsedInEditorialGrid: featuredProducts.length,
    legacyToySkus: skuMigrations.length, skuCollisions: collisions,
  }, null, 2));

  if (apply) {
    for (const row of skuMigrations) {
      const result = await products.updateOne({ _id: row._id, sku: row.oldSku }, { $set: { sku: row.newSku } });
      if (result.modifiedCount !== 1) throw new Error(`SKU update stopped at product ${String(row._id)}; inspect the backup and current data`);
    }
    await db.collection("homepages").findOneAndUpdate(
      {},
      { $set: { sections, updatedAt: new Date() }, $inc: { version: 1 }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, returnDocument: "after" },
    );
    const remaining = await products.countDocuments({ sku: /^TOY-/i });
    if (remaining) throw new Error(`Homepage seeded, but ${remaining} legacy SKU(s) remain; review the output and rerun after resolving`);
    console.log("Homepage sections seeded and legacy SKU prefixes verified");
  }
} finally {
  await client.close();
}
