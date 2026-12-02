import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createGunzip } from "node:zlib";
import { MongoClient } from "mongodb";

const root = fileURLToPath(new URL("../../", import.meta.url));
const args = process.argv.slice(2);
const production = args.includes("--production");
const apply = args.includes("--apply");
const backupArg = args.find((arg) => arg.startsWith("--backup="))?.slice("--backup=".length);
const supported = args.every((arg) => ["--production", "--apply"].includes(arg) || arg.startsWith("--backup="));
if (!supported) throw new Error("Usage: pnpm catalog:migrate [--production] [--apply --backup=path/to/archive.gz]");

const retired = [
  "shortDescription", "subSubCategory", "material", "weight", "breadth", "length",
  "height", "dimensions", "type", "minimumAge", "idealAge", "maximumAge",
  "isFeatured", "isTopRated", "isUpsell", "isOnSale",
];

const envText = await readFile(resolve(root, "api", ".env"), "utf8");
const productionLine = envText.split(/\r?\n/).filter((line) => /^\s*#\s*NEW_DB_URL\s*=/.test(line));
if (production && productionLine.length !== 1) throw new Error("Expected exactly one commented production NEW_DB_URL in api/.env");
const uri = production
  ? parseEnv(productionLine[0].replace(/^\s*#\s*/, "")).NEW_DB_URL
  : parseEnv(envText).NEW_DB_URL;
if (!uri) throw new Error("NEW_DB_URL is missing");
const dbName = decodeURIComponent(new URL(uri).pathname.slice(1));
if (!/^[\w-]+$/.test(dbName)) throw new Error("MongoDB URI must name one database");

if (apply) {
  if (!backupArg) throw new Error("Apply requires --backup=path/to/a fresh MongoDB archive");
  const backup = resolve(root, backupArg);
  const metadata = await stat(backup);
  if (!metadata.isFile() || metadata.size === 0 || !basename(backup).startsWith(production ? "production-" : "configured-")) {
    throw new Error("The backup must be a nonempty archive for the selected environment");
  }
  if (Date.now() - metadata.mtimeMs > 24 * 60 * 60 * 1000) {
    throw new Error("Create a fresh backup before applying this catalogue migration");
  }
  let bytes = 0;
  for await (const chunk of createReadStream(backup).pipe(createGunzip())) bytes += chunk.length;
  if (!bytes) throw new Error("Backup archive failed gzip validation");
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
try {
  await client.connect();
  const products = client.db(dbName).collection("products");
  const query = { $or: retired.map((field) => ({ [field]: { $exists: true } })) };
  const report = Object.fromEntries(await Promise.all(retired.map(async (field) =>
    [field, await products.countDocuments({ [field]: { $exists: true } })])));
  const indexes = await products.listIndexes().toArray();
  const obsoleteIndexes = indexes.filter((index) =>
    [...Object.keys(index.key), ...Object.keys(index.weights ?? {})]
      .some((field) => retired.includes(field)));
  const affected = await products.countDocuments(query);
  const legacySkus = await products.find({ sku: /^TOY-/i }, { projection: { _id: 1, sku: 1 } }).toArray();
  const skuMigrations = legacySkus.map(({ _id, sku }) => ({ _id, oldSku: sku, newSku: sku.replace(/^TOY-/i, "RAT-") }));
  let skuCollisions = 0;
  for (const row of skuMigrations) {
    if (await products.findOne({ _id: { $ne: row._id }, sku: row.newSku }, { projection: { _id: 1 } })) skuCollisions += 1;
  }
  if (apply && skuCollisions) throw new Error(`Cannot migrate SKU prefixes: ${skuCollisions} RAT- SKU collision(s) must be resolved manually first`);
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", database: dbName, affected,
    fields: report, indexesToDrop: obsoleteIndexes.map((index) => index.name),
    skuPrefixes: { legacyToy: skuMigrations.length, collisions: skuCollisions,
      examples: skuMigrations.slice(0, 10).map(({ oldSku, newSku }) => ({ oldSku, newSku })) } }, null, 2));
  if (apply && affected) {
    await products.updateMany(query, { $unset: Object.fromEntries(retired.map((field) => [field, ""])) });
  }
  if (apply) {
    for (const row of skuMigrations) {
      await products.updateOne({ _id: row._id, sku: row.oldSku }, { $set: { sku: row.newSku } });
    }
  }
  if (apply) {
    for (const index of obsoleteIndexes) await products.dropIndex(index.name);
    const remaining = await products.countDocuments(query);
    if (remaining) throw new Error(`Migration incomplete: ${remaining} products still contain retired fields`);
    const legacySkuRemaining = await products.countDocuments({ sku: /^TOY-/i });
    if (legacySkuRemaining) throw new Error(`SKU migration incomplete: ${legacySkuRemaining} products still use TOY-`);
    console.log("Catalogue fields and SKU prefixes migration verified");
  }
} finally {
  await client.close();
}
