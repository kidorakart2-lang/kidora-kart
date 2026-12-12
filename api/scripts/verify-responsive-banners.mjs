// Isolated verification. Requires local MongoDB on port 27128. Network storage
// operations are intercepted here to verify object headers and inject failures.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import sharp from "sharp";

const serving = process.argv.includes("--serve");
const database = `banner_verify_${randomUUID().replaceAll("-", "")}`;
const port = serving ? 5128 : 5127;
const base = "http://127.0.0.1:" + port;
Object.assign(process.env, {
  NODE_ENV: "test",
  NEW_DB_URL: `mongodb://127.0.0.1:27128/${database}`,
  JWT_SECRET: "local-banner-verification",
  REVALIDATE_SECRET: "local-banner-verification",
  FRONTEND_URL: base,
  CLOUDFLARE_PUBLIC_URL: base + "/api/fixture-assets",
  CLOUDFLARE_BUCKET_NAME: "local-banner-verification",
});
const { default: admin } = await import("../src/routes/admin/adminBanner.routes.ts");
const { default: publicBanners } = await import("../src/routes/web/banner.routes.ts");
const { default: User } = await import("../src/models/user.ts");
const { default: Banner } = await import("../src/models/banner.ts");
const { default: Job } = await import("../src/models/job.ts");
const { s3Client } = await import("../src/config/cloudflare.config.ts");
const { optimizeImage, imageProfiles } = await import("../src/lib/imageOptimization.ts");
const { bannerSources, bannerSpec } = await import("../src/contracts/responsiveBanner.ts");
const { uploadToR2 } = await import("../src/lib/cloudflare.ts");
const { bannerMaxFileBytes } = await import("../src/contracts/responsiveBanner.ts");

const adminId = new mongoose.Types.ObjectId();
const token = jwt.sign({ _id: String(adminId) }, process.env.JWT_SECRET);
const objects = new Map();
let failureMode;
let putCount = 0;
let refreshes = 0;
s3Client.send = async (command) => {
  const { Key: key, Body: bytes, CacheControl, ContentType, IfNoneMatch, ACL } = command.input;
  if (bytes) {
    if (failureMode === "put" && key.includes("/mobile/")) throw new Error("Injected storage upload failure");
    assert.equal(ACL, undefined);
    assert.equal(IfNoneMatch, "*");
    assert.equal(ContentType, "image/webp");
    assert.match(CacheControl, /immutable/);
    assert.ok(!objects.has(key));
    objects.set(key, bytes);
    putCount++;
  } else {
    if (failureMode === "delete") throw new Error("Injected storage delete failure");
    objects.delete(key);
  }
  return {};
};

const app = express();
app.use(express.json(), cookieParser());
app.use("/api/admin/banner", admin);
app.use("/api/website/banner", publicBanners);
app.get("/api/admin/csrf-token", (_req, res) => {
  res.cookie("csrfToken", "banner-test").json({ _status: true, csrfToken: "banner-test" });
});
app.post("/api/revalidate", (req, res) => {
  assert.equal(req.headers.authorization, "Bearer local-banner-verification");
  assert.deepEqual(req.body.tags, ["homepage"]);
  refreshes++;
  res.json({ success: true, revalidated: req.body.tags });
});
app.get("/api/fixture-assets/*key", (req, res) => {
  const body = objects.get(req.params.key.join("/"));
  if (!body) return res.sendStatus(404);
  res.type("webp").set("Cache-Control", "public,max-age=31536000,immutable").send(body);
});
app.get("/api/website/home-page", (_req, res) => res.json({ _status: true, _data: { sections: [{ _id: "hero", type: "banner", order: 0, config: {} }] } }));
app.get("/api/website/cache-version", (_req, res) => res.json({ _status: true, _data: { version: refreshes } }));
app.all("/api/{*path}", (_req, res) => res.json({ _status: true, _data: [] }));

await mongoose.connect(process.env.NEW_DB_URL, { serverSelectionTimeoutMS: 5000 });
await User.collection.insertOne({ _id: adminId, role: "admin", email: "banner-test@example.test", status: true, deletedAt: null });
const server = app.listen(port, "127.0.0.1");
await new Promise((resolve, reject) => server.on("listening", resolve).on("error", reject));
const headers = { Authorization: "Bearer " + token, Cookie: "csrfToken=banner-test", "x-csrf-token": "banner-test" };
const form = (fields = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const send = async (path, body, method = "POST", auth = headers) => {
  const response = await fetch(base + "/api/admin/banner" + path, { method, headers: auth, body });
  return { status: response.status, ...await response.json() };
};
const image = (width, height, color = "#b69b66") =>
  sharp({ create: { width, height, channels: 4, background: color } }).png().toBuffer();
function add(data, device, bytes, type = "image/png") {
  data.append(device, new Blob([bytes], { type }), device + ".png");
  return data;
}
const update = (banner, data) => send("/update/" + banner._id, data, "PUT");
const list = async () => (await (await fetch(base + "/api/website/banner")).json())._data;
const asset = (record, device) => record.images[device].fileName;

try {
  const [wide, tablet, mobile, tiny] = await Promise.all([
    image(2304, 1200), image(1200, 1000, "#87565f"), image(1080, 750, "#71424d"), image(300, 210),
  ]);
  assert.equal((await send("/create", form(), "POST", {})).status, 401);
  assert.equal((await send("/create", form(), "POST", { Authorization: headers.Authorization })).status, 403);
  assert.equal((await send("/create", form({ description: "No desktop" }))).status, 422);
  assert.equal((await send("/create", add(form({ description: "Bad position", objectPosition: '{"mobile":"calc(10px)"}' }), "desktop", wide))).status, 422);
  assert.equal((await send("/create", add(form({ description: "Bad link", link: '{"type":"external","externalUrl":"ftp://example.test"}' }), "desktop", wide))).status, 422);
  assert.equal((await send("/create", add(form({ description: "Bad file" }), "desktop", Buffer.from("not an image")))).status, 422);
  assert.equal((await send("/create", add(form({ description: "Spoofed type" }), "desktop", wide, "image/jpeg"))).status, 422);
  assert.equal((await send("/create", add(form({ description: "Too big" }), "desktop", Buffer.alloc(bannerMaxFileBytes + 1024)))).status, 413);
  const before = await list();
  const legacy = await Banner.create({ description: "Legacy artwork", image: "/placeholder.svg", order: 3 });
  const only = await send("/create", add(form({ description: "Desktop only", order: "1" }), "image", wide));
  assert.equal(only.status, 201, JSON.stringify(only));
  assert.equal(only._data.images.desktop.width, 1920);
  assert.equal(only._data.images.desktop.height, 1000);
  assert.equal(only._data.image, only._data.images.desktop.url);
  assert.equal((await list()).length, before.length + 2);
  assert.deepEqual(bannerSources(legacy.toObject(), "mobile"), ["/placeholder.svg"]);
  const all = form({ description: "Responsive artwork", altText: "Gold jewellery campaign", order: "0", objectPosition: '{"mobile":"15% 70%"}' });
  add(add(add(all, "desktop", wide), "tablet", tablet), "mobile", mobile);
  let response = await send("/create", all);
  assert.equal(response.status, 201, JSON.stringify(response));
  let row = response._data;
  assert.equal(row.images.mobile.originalWidth, 1080);
  assert.equal(row.objectPosition.mobile, "15% 70%");
  const published = (await list())[0];
  assert.equal(published._id, row._id);
  assert.equal(published.images.mobile.fileName, undefined);
  const oldDesktop = asset(row, "desktop");
  const oldMobile = asset(row, "mobile");
  const oldTablet = asset(row, "tablet");
  response = await update(row, add(form({ version: String(row.__v) }), "mobile", tiny));
  assert.equal(response.status, 200, JSON.stringify(response));
  row = response._data;
  assert.equal(asset(row, "desktop"), oldDesktop);
  assert.equal(row.images.mobile.width, 300, "low resolution never upscales");
  assert.notEqual(row.images.mobile.width / row.images.mobile.height, bannerSpec.mobile.width / bannerSpec.mobile.height, "unmatched ratio is preserved");
  assert.ok(!objects.has(oldMobile));
  assert.equal((await update(row, form({ removeImages: '["desktop"]' }))).status, 422);
  assert.equal((await update(row, form({ version: "0", title: "Stale edit" }))).status, 409);
  const newMobile = asset(row, "mobile");
  response = await update(row, add(form({ removeImages: '["tablet","mobile"]', objectPosition: '{"desktop":"35% 60%"}' }), "desktop", wide));
  assert.equal(response.status, 200, JSON.stringify(response));
  row = response._data;
  assert.equal(row.objectPosition.desktop, "35% 60%");
  assert.equal(row.images.tablet, undefined);
  assert.ok(!objects.has(oldDesktop) && !objects.has(oldTablet) && !objects.has(newMobile));

  const size = objects.size;
  const key = asset(row, "desktop");
  failureMode = "put";
  assert.equal((await update(row, add(add(form(), "desktop", wide), "mobile", mobile))).status, 502);
  failureMode = undefined;
  assert.equal(objects.size, size, "earlier uploads are cleaned up on failure");
  const findOneAndUpdate = Banner.findOneAndUpdate;
  Banner.findOneAndUpdate = () => { throw new Error("Injected Mongo write failure"); };
  try { assert.equal((await update(row, add(form(), "desktop", wide))).status, 500); }
  finally { Banner.findOneAndUpdate = findOneAndUpdate; }
  assert.equal(objects.size, size);
  assert.ok(objects.has(key), "database failure preserves previous image");
  assert.equal((await list())[0].image, row.image);

  const duplicate = await Banner.create({ description: "Shared artwork", image: row.image, status: false });
  assert.equal((await send("/delete/" + row._id, form(), "PUT")).status, 200);
  assert.ok(objects.has(key));
  assert.equal((await send("/restore/" + row._id, form(), "PUT")).status, 200);
  assert.equal((await list())[0]._id, row._id);
  await send("/delete/" + row._id, form(), "PUT");
  assert.equal((await send("/delete/" + row._id, form(), "PUT")).status, 200);
  assert.ok(objects.has(key), "referenced assets are retained");
  await send("/delete/" + duplicate._id, form(), "PUT");
  failureMode = "delete";
  assert.equal((await send("/delete/" + duplicate._id, form(), "PUT")).status, 200);
  assert.ok(await Job.exists({ type: "delete-banner-asset", "payload.key": key }));
  failureMode = undefined;
  const scheduled = await Banner.create({ description: "Future", image: "/future.webp", startsAt: new Date(Date.now() + 3600_000) });
  await send("/change-status", form({ id: scheduled.id }));
  await send("/change-status", form({ id: scheduled.id }));
  assert.ok(!(await list()).some((banner) => banner._id === scheduled.id));
  assert.ok(refreshes >= 10);
  const opaque = await sharp(wide).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const rotated = await optimizeImage(opaque, imageProfiles.desktop, "image/jpeg");
  assert.equal(rotated.originalWidth, 1200);
  assert.equal(rotated.originalHeight, 2304);
  const excessive = await image(5000, 5000);
  await assert.rejects(optimizeImage(excessive, imageProfiles.desktop));
  for (const folder of ["products", "categories"]) {
    const sample = await uploadToR2({ buffer: wide, originalname: "legacy.jpg", mimetype: "image/png" }, folder, 80);
    assert.equal(sample.width, 1200);
    assert.equal(sample.height, 625);
    assert.match(sample.fileName, new RegExp("^" + folder + "/"));
  }
  console.log(`Responsive banner API passed with real MongoDB and Sharp, ${putCount} intercepted uploads, ${refreshes} revalidations.`);

  if (serving) {
    const demo = form({ description: "Responsive test banner", altText: "Gold jewellery campaign", order: "0",
      objectPosition: '{"mobile":"15% 70%","tablet":"35% 75%","desktop":"45% 65%"}' });
    add(add(add(demo, "desktop", wide), "tablet", tablet), "mobile", mobile);
    assert.equal((await send("/create", demo)).status, 201);
    console.log("Browser fixtures ready on 5128");
    await new Promise((resolve) => { process.once("SIGINT", resolve); process.once("SIGTERM", resolve); });
  }
} finally {
  server.closeAllConnections();
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
