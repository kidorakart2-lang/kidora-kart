import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import mongoose from "mongoose";
import Product from "../src/models/product.js";
import Category from "../src/models/category.js";
import { uploadToR2 } from "../src/lib/cloudflare.js";

const apply = process.argv.includes("--apply");
const root = new URL("../../data/Necklace/", import.meta.url);
const env = await readFile(new URL("../.env", import.meta.url), "utf8");
const productionLines = env.split(/\r?\n/).filter(line => /^\s*#\s*NEW_DB_URL\s*=/.test(line));
if (productionLines.length !== 1) throw new Error("Expected exactly one commented production NEW_DB_URL.");
const uri = parseEnv(productionLines[0]!.replace(/^\s*#\s*/, "")).NEW_DB_URL!;
if (uri === parseEnv(env).NEW_DB_URL) throw new Error("Production and staging connections must differ.");

const folders = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory());
const drafts = await Promise.all(folders.map(async ({ name: folder }) => {
  const dir = new URL(folder + "/", root);
  const files = await readdir(dir);
  const detailsFile = files.find(file => file.toLowerCase() === "details.txt");
  if (!detailsFile) throw new Error("Missing details in " + folder);
  const details = await readFile(new URL(detailsFile, dir), "utf8");
  const fields = Object.fromEntries([...details.matchAll(/^\s*([\w-]+)[ \t]*:-[ \t]*([^\r\n]*)/gm)]
    .map(([, key, value]) => [key, value!.trim()]));
  const name = fields.Name;
  const description = fields.Description;
  const order = Number(fields.Display);
  const images = files.filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
  // Prefer a standalone product photo for the thumbnail.
  const first = images.findIndex(file => /display|bust|flat lay/i.test(file));
  if (first > 0) images.unshift(images.splice(first, 1)[0]!);
  if (!name || !description || !Number.isInteger(order) || order < 0 || images.length === 0) {
    throw new Error("Incomplete source product in " + folder);
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { name, description, order, images, dir, slug, code: "RAT-NECKLACE-" + folder };
}));
if (new Set(drafts.map(draft => draft.slug)).size !== drafts.length) throw new Error("Duplicate source slugs.");

try {
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const category = await Category.findOne({ slug: "necklace", status: true, deletedAt: null }).select("_id").lean();
  if (!category) throw new Error("Production Necklace category is missing.");
  const collisions = await Product.find({
    $or: [{ slug: { $in: drafts.map(draft => draft.slug) } }, { code: { $in: drafts.map(draft => draft.code) } }],
  }).select("slug code name deletedAt").lean();
  let existing = 0;
  const pending = drafts.filter(draft => {
    const matches = collisions.filter(item => item.code === draft.code || item.slug === draft.slug);
    if (matches.length === 1 && matches[0]?.slug === draft.slug &&
        matches[0].name === draft.name && !matches[0].deletedAt) {
      if (matches[0].code !== draft.code) {
        existing++;
        console.log(draft.code + ": matching production product kept");
      }
      return false;
    }
    if (matches.length) {
      throw new Error("Existing production product conflicts with " + draft.code);
    }
    return true;
  });
  console.log(`${drafts.length} source products, ${pending.length} to insert, ${drafts.length - pending.length - existing} already imported, ${existing} existing listings kept.`);
  if (apply) {
    for (const draft of pending.sort((a, b) => a.order - b.order)) {
      const start = performance.now();
      const urls = await Promise.all(draft.images.map(async (filename) => {
        const buffer = await readFile(new URL(encodeURIComponent(filename), draft.dir));
        const hash = createHash("sha256").update(buffer).digest("hex").slice(0, 16);
        const key = `products/necklace-import/${draft.slug}/${hash}.webp`;
        const { url } = await uploadToR2({ buffer, originalname: filename }, "products", 80, draft.name, key);
        const check = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15_000) });
        if (!check.ok || !check.headers.get("content-type")?.startsWith("image/webp")) {
          throw new Error("The public R2 image failed verification for " + draft.code);
        }
        return url;
      }));
      const now = new Date();
      const result = await Product.collection.updateOne({ code: draft.code }, {
        // A draft without inventory or commercial terms is intentionally incomplete.
        $setOnInsert: {
          code: draft.code, sku: draft.code, slug: draft.slug, name: draft.name,
          description: draft.description, order: draft.order, category: [category._id],
          image: urls[0], images: urls.slice(1), stock: 0, status: "draft",
          deletedAt: null, createdAt: now, updatedAt: now,
        },
      }, { upsert: true });
      console.log(`${draft.code}: ${result.upsertedCount ? "inserted" : "already present"}, ${urls.length} R2 images verified in ${Math.round(performance.now() - start)} ms`);
    }
    const verified = await Product.countDocuments({ code: { $in: drafts.map(draft => draft.code) }, status: "draft" });
    if (verified + existing !== drafts.length) throw new Error("Production catalog verification failed.");
    console.log(`Verified ${verified} imported production drafts and ${existing} existing products.`);
  }
} finally {
  await mongoose.disconnect();
}
