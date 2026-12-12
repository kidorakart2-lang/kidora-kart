// Run against the isolated --serve fixture and the two local Next apps.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { MongoClient } from "mongodb";
import jwt from "jsonwebtoken";
import sharp from "sharp";
import { bannerRatio, bannerSpec } from "../src/contracts/responsiveBanner.ts";

const web = "http://localhost:3128";
const dashboard = "http://localhost:3129";
const browser = await chromium.launch({ channel: "chrome" });
const sizes = [
  [320, 568], [360, 800], [390, 844], [430, 932], [639, 960], [640, 960],
  [768, 1024], [1023, 768], [1024, 768], [1366, 768], [1440, 900],
  [1920, 1080], [2560, 1440], [3440, 1440],
];
const positions = { mobile: "15% 70%", tablet: "35% 75%", desktop: "45% 65%" };
const adminOnly = process.argv.includes("--admin-only");
try {
  for (const [width, height] of adminOnly ? [] : sizes) {
    // The fixture API is a loopback origin outside the production CDN allowlist.
    const context = await browser.newContext({ viewport: { width, height }, bypassCSP: true, hasTouch: width <= 430 });
    try {
      const page = await context.newPage();
      const responses = [];
      const errors = [];
      page.on("response", (response) => {
        if (response.url().includes("/fixture-assets/banner/")) responses.push(response);
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.bannerCLS = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.bannerCLS += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      const initial = await page.goto(web, { timeout: 120_000, waitUntil: "load" });
      assert.ok(initial.ok());
      assert.match(await initial.text(), /<picture/, "the server emits the first picture");
      const hero = page.getByRole("region", { name: "Featured collections" });
      await expect(hero.locator(".swiper-initialized")).toBeVisible({ timeout: 30_000 });
      const banner = hero.getByRole("img", { name: "Gold jewellery campaign" });
      const device = width >= bannerSpec.desktop.minWidth ? "desktop" : width >= bannerSpec.tablet.minWidth ? "tablet" : "mobile";
      await expect(banner).toBeVisible();
      await expect.poll(() => banner.evaluate((img) => img.naturalWidth)).toBe(bannerSpec[device].width);
      const geometry = await banner.evaluate((img) => ({
        source: img.currentSrc,
        priority: img.fetchPriority,
        fit: getComputedStyle(img).objectFit,
        position: getComputedStyle(img).objectPosition,
        width: img.getBoundingClientRect().width,
        height: img.getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth > innerWidth,
        cls: window.bannerCLS,
      }));
      assert.match(geometry.source, new RegExp(`/banner/${device}/`));
      assert.equal(geometry.priority, "high");
      assert.equal(geometry.fit, "cover");
      assert.equal(geometry.position, positions[device]);
      const expectedHeight = Math.min(geometry.width / bannerRatio(device), device === "mobile" ? Infinity : height * .82);
      assert.ok(Math.abs(geometry.height - expectedHeight) <= 1, JSON.stringify(geometry));
      assert.equal(geometry.overflow, false, JSON.stringify(geometry));
      assert.equal(responses.length, 1, "one initial banner image across all slides");
      assert.deepEqual(errors, []);
      const cta = hero.getByRole("link", { name: "Shop Now" });
      await expect(cta).toBeVisible();
      const heroBounds = await hero.boundingBox();
      const ctaBounds = await cta.boundingBox();
      assert.ok(ctaBounds.y + ctaBounds.height <= heroBounds.y + heroBounds.height);
      console.log(`${width}x${height} ${device}, ${Math.round(geometry.width)}x${Math.round(geometry.height)}, ${(await responses[0].body()).length} banner bytes, CLS ${geometry.cls.toFixed(4)}`);
      if (width === 390) {
        const session = await context.newCDPSession(page);
        const point = { x: 310, y: Math.round(heroBounds.y + heroBounds.height * .30) };
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        for (const x of [270, 210, 150, 90, 30, 12]) {
          await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, x }] });
        }
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await expect.poll(() => responses.length).toBe(2);
      }
      if (width === 1440) {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(hero.locator(".swiper-wrapper")).toHaveCSS("transition-duration", "0s");
        await hero.getByRole("button", { name: "Next slide" }).press("Enter");
        await expect.poll(() => responses.length).toBe(2);
        await hero.getByRole("button", { name: "Next slide" }).press("Enter");
        await expect(hero.locator(".swiper-slide-active img")).toHaveAttribute("src", "/placeholder.svg");
      }
    } finally {
      await context.close();
    }
  }

  if (!adminOnly) {
    const failedImageContext = await browser.newContext({ viewport: { width: 390, height: 844 }, bypassCSP: true });
    try {
      const page = await failedImageContext.newPage();
      let failures = 0;
      await page.route("**/fixture-assets/banner/mobile/**", (route) => { failures++; return route.abort(); });
      await page.goto(web);
      const image = page.getByRole("img", { name: "Gold jewellery campaign" });
      await expect.poll(() => image.evaluate((img) => img.currentSrc)).toContain("/banner/tablet/");
      assert.equal(failures, 1);
    } finally {
      await failedImageContext.close();
    }
  }

  // Obtain a session solely from the isolated fixture database.
  const db = new MongoClient("mongodb://127.0.0.1:27128");
  let admin;
  try {
    const { databases } = await db.db("admin").admin().listDatabases();
    const fixtures = databases.filter(({ name }) => /^banner_verify_[a-f0-9]{32}$/.test(name));
    assert.equal(fixtures.length, 1);
    admin = await db.db(fixtures[0].name).collection("users").findOne({ email: "banner-test@example.test" });
    assert.ok(admin);
  } finally {
    await db.close();
  }
  const token = jwt.sign({ _id: String(admin._id) }, "local-banner-verification");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addCookies([{ name: "adminToken", value: token, url: dashboard }]);
    const page = await context.newPage();
    await page.goto(dashboard + "/dashboard/banners", { timeout: 120_000 });
    await page.getByRole("button", { name: "Add Banner" }).click({ timeout: 60_000 });
    const editor = page.getByRole("dialog", { name: "Add Banner" });
    const description = "Browser test banner " + Date.now();
    await editor.getByLabel("Description", { exact: true }).fill(description);
    await editor.getByLabel("Display order").fill("10");
    const buffer = await sharp({ create: { width: 960, height: 840, channels: 3, background: "#956c35" } }).png().toBuffer();
    for (const device of ["desktop", "mobile"]) {
      await editor.getByLabel(`Upload ${device} banner`).setInputFiles({ name: "jewellery.png", mimeType: "image/png", buffer });
    }
    await expect(editor.getByText("Below recommended resolution", { exact: false })).toHaveCount(2);
    await expect(editor.getByText("Aspect ratio differs", { exact: false })).toHaveCount(2);
    await editor.getByRole("button", { name: "Crop", exact: true }).last().click();
    const crop = page.getByRole("dialog", { name: "Crop banner artwork" });
    await expect(crop.getByText("Crop output 960 × 666 px")).toBeVisible();
    await crop.getByRole("button", { name: "Confirm crop" }).click();
    await expect(crop).toBeHidden();
    await expect(editor.getByText("960 × 666 px")).toBeVisible();
    await editor.getByRole("button", { name: "Mobile", exact: true }).click();
    const preview = editor.getByRole("region", { name: "Responsive preview" });
    await expect(preview.locator(".ratnavya-banner-frame img")).toHaveAttribute("src", /^blob:/);
    await editor.getByLabel("Hide banner text, buttons and overlay").check();
    await expect(preview.getByText("Shop Now")).toHaveCount(0);
    const [save] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/admin/banner/create"), { timeout: 30_000 }),
      editor.getByRole("button", { name: "Create Banner" }).click(),
    ]);
    assert.equal(save.status(), 201, await save.text());
    await expect(editor).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(description, { exact: true })).toBeVisible();
    console.log("Admin browser passed upload warnings, crop export, responsive preview, image-only mode and form save.");
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
