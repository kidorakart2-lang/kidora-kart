// Sets the shop-by-price bands in the saved homepage to the standard four:
// Under 199, 200-499, 500-799, 800-1499. Run from api/: node scripts/update-shop-price.mjs
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";

const root = fileURLToPath(new URL("../../", import.meta.url));
const env = await readFile(resolve(root, "api", ".env"), "utf8");
const line = env.split(/\r?\n/).find((row) => /^\s*NEW_DB_URL\s*=/.test(row));
if (!line) throw new Error("NEW_DB_URL not found in api/.env");
const uri = line.replace(/^\s*NEW_DB_URL\s*=\s*/, "").trim().replace(/^["']|["']$/g, "");
const dbName = decodeURIComponent(new URL(uri).pathname.slice(1));
if (!dbName) throw new Error("NEW_DB_URL must name a database");

const ranges = [
  { label: "Under ₹199", min: 0, max: 199 },
  { label: "₹200–₹499", min: 200, max: 499 },
  { label: "₹500–₹799", min: 500, max: 799 },
  { label: "₹800–₹1,499", min: 800, max: 1499 },
];

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
try {
  await client.connect();
  const db = client.db(dbName);
  const doc = await db.collection("homepages").findOne({});
  if (!doc) {
    console.log("no homepages document; the storefront fallback now uses these bands");
    process.exit(0);
  }
  let changed = 0;
  const sections = (doc.sections ?? []).map((section) => {
    if (section.type !== "shop-by-price") return section;
    changed += 1;
    return { ...section, config: { ...(section.config ?? {}), ranges } };
  });
  console.log("shop-by-price sections found:", changed);
  if (changed) {
    await db.collection("homepages").updateOne({ _id: doc._id }, { $set: { sections, updatedAt: new Date() } });
    console.log("updated");
  }
} finally {
  await client.close();
}
