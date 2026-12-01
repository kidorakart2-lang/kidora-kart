/**
 * Rewrite stored image URLs from the raw R2 public host to the CDN host.
 *
 *   pnpm images:cdn                      # dry run against production (commented NEW_DB_URL)
 *   pnpm images:cdn -- --apply           # write the changes
 *   pnpm images:cdn -- --local           # use the active NEW_DB_URL instead
 *   pnpm images:cdn -- --from <host> --to <host>
 *
 * Only the hostname is rewritten; object keys, query strings and every other
 * character stay identical, so each URL still resolves to the same R2 object.
 * Idempotent: after one successful apply the run reports zero documents.
 *
 * Always run `node scripts/backup-mongodb.mjs --production` first.
 */
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
// The driver is a dependency of the api workspace, not the repo root.
const { MongoClient } = createRequire(join(root, "api", "package.json"))("mongodb");
const args = process.argv.slice(2);

const apply = args.includes("--apply");
const useLocal = args.includes("--local");
const readArg = (name, fallback) => {
  const index = args.indexOf(name);
  return index !== -1 && args[index + 1] ? args[index + 1] : fallback;
};

const fromHost = readArg("--from", "pub-fd92fbed57584d69b870af038bded473.r2.dev").replace(/^https?:\/\//, "");
const toHost = readArg("--to", "cdn.ratnavya.in").replace(/^https?:\/\//, "");

if (fromHost === toHost) {
  throw new Error("--from and --to must differ.");
}

const envText = await readFile(join(root, "api", ".env"), "utf8");
const lines = envText.split(/\r?\n/);
const pickUri = (line) => {
  const parsed = parseEnv(line.replace(/^\s*#\s*/, ""));
  return parsed.NEW_DB_URL ?? parsed.MONGODB_URI;
};

const commented = lines.filter((line) => /^\s*#\s*(NEW_DB_URL|MONGODB_URI)\s*=/.test(line));
const uri = useLocal || commented.length === 0 ? parseEnv(envText).NEW_DB_URL : pickUri(commented[0]);
if (!uri) throw new Error("No MongoDB URI found in api/.env");

const dbName = new URL(
  uri.replace(/^mongodb\+srv:\/\//, "http://").replace(/^mongodb:\/\//, "http://"),
).pathname.replace(/^\//, "");

const hostPattern = new RegExp(`https?://${fromHost.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[/?#]|$)`, "gi");

/** Deep-copy a BSON value, rewriting the old host everywhere it appears. */
const transform = (value, counter) => {
  if (typeof value === "string") {
    if (!value.includes(fromHost)) return value;
    return value.replace(hostPattern, () => {
      counter.count += 1;
      return `https://${toHost}`;
    });
  }
  if (Array.isArray(value)) return value.map((item) => transform(item, counter));
  if (value === null || typeof value !== "object") return value;
  // Leave BSON scalars (ObjectId, Decimal128, Date) and binary blobs untouched.
  if (value._bsontype || value instanceof Date || Buffer.isBuffer(value)) return value;

  const result = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = transform(item, counter);
  }
  return result;
};

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
await client.connect();
const db = client.db(dbName);

console.log(`Database : ${dbName} (${useLocal ? "active NEW_DB_URL" : "commented = production"})`);
console.log(`Mode     : ${apply ? "APPLY" : "DRY RUN"}`);
console.log(`Rewrite  : https://${fromHost}/  ->  https://${toHost}/\n`);

const collections = (await db.listCollections().toArray())
  .map((entry) => entry.name)
  .filter((name) => !name.startsWith("system."))
  .sort();

const summary = [];
let totalDocs = 0;
let totalUrls = 0;
let samplesShown = 0;

for (const name of collections) {
  const collection = db.collection(name);
  const cursor = collection.find({});
  const operations = [];
  let docsChanged = 0;
  let urlsChanged = 0;

  for await (const doc of cursor) {
    const counter = { count: 0 };
    const set = {};
    for (const [key, value] of Object.entries(doc)) {
      if (key === "_id") continue;
      const next = transform(value, counter);
      if (!isDeepStrictEqual(next, value)) set[key] = next;
    }
    if (counter.count === 0) continue;

    docsChanged += 1;
    urlsChanged += counter.count;

    if (samplesShown < 3) {
      const before = JSON.stringify(doc).match(hostPattern)?.[0] ?? `https://${fromHost}`;
      const after = before.replace(hostPattern, `https://${toHost}`);
      console.log(`  sample [${name}] ${doc._id}\n    - ${before}\n    + ${after}`);
      samplesShown += 1;
    }

    if (apply) operations.push({ updateOne: { filter: { _id: doc._id }, update: { $set: set } } });
  }

  if (apply && operations.length > 0) {
    for (let i = 0; i < operations.length; i += 500) {
      await collection.bulkWrite(operations.slice(i, i + 500), { ordered: true });
    }
  }

  if (docsChanged > 0) {
    summary.push({ collection: name, docs: docsChanged, urls: urlsChanged });
    totalDocs += docsChanged;
    totalUrls += urlsChanged;
  }
}

console.log("\nCollection                     docs    URLs");
for (const row of summary) {
  console.log(`  ${row.collection.padEnd(26)} ${String(row.docs).padStart(5)} ${String(row.urls).padStart(7)}`);
}
console.log(`  ${"TOTAL".padEnd(26)} ${String(totalDocs).padStart(5)} ${String(totalUrls).padStart(7)}`);

if (apply) {
  // Re-scan to prove nothing still references the old host.
  let remaining = 0;
  for (const name of collections) {
    for await (const doc of db.collection(name).find({})) {
      const counter = { count: 0 };
      for (const [key, value] of Object.entries(doc)) {
        if (key === "_id") continue;
        transform(value, counter);
      }
      remaining += counter.count;
    }
  }
  console.log(`\nVerification: ${remaining} URL(s) still use ${fromHost}.`);
  if (remaining > 0) process.exitCode = 1;
} else if (totalDocs > 0) {
  console.log("\nDry run only. Re-run with --apply to write these changes.");
} else {
  console.log("\nNothing to change — already on the target host.");
}

await client.close();
