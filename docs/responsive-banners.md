# Responsive banners

Existing banner records with only `image` still render. The admin editor adds optional per-device WebP artwork, accessible alt text, focal points, placement, display order and start/end times. New homepage banners require a desktop upload. Choose **Homepage → Banner** to select which banners appear in the editable home page. The default homepage uses homepage and unclassified legacy banners.

| Artwork | Viewport | Recommended canvas | Ratio |
| --- | --- | --- | --- |
| Desktop | 1024px and wider | 1920 × 1000 | 48:25 |
| Tablet | 640–1023px | 1200 × 1000 | 6:5 |
| Mobile | Below 640px | 1080 × 750 | 36:25 |

The shared contract lives in `api/src/contracts/responsiveBanner.ts`. Both Next apps import it as `@banner`. The storefront uses Tailwind's matching `sm` and `lg` breakpoints. Include the monorepo source in both Next build contexts.

## Admin workflow

1. Add or edit in **Banners**. Drag artwork into a device card or use its file picker. The editor shows resolution, source size, and the saved WebP size if available. The browser warns about undersized and off-ratio artwork.
2. Use **Crop** to frame artwork with drag, zoom, or keyboard-accessible position sliders. The export uses source pixels in a lossless PNG and Sharp encodes it once on save. Cancel retains the current selection. Existing remote images can be cropped when their CDN allows canvas access through CORS. If it does not, select a local copy. Crops over 12 MB can be made smaller before export.
3. Choose each device's focal point and check the responsive preview. When the artwork already includes text, select **Hide banner text, buttons and overlay** for an image-only slide. A configured destination remains clickable.
4. Save. A failed save leaves staged files in the editor for retry. Uploading and saving use the existing Fetch transport, which reports pending and completion states. The endpoint returns the final optimized sizes after save.
5. Remove tablet or mobile artwork independently. Deleting moves a banner to trash while preserving its images for restoration. Deleting from trash permanently removes the record and eligible unreferenced assets.

The preview shares the storefront's ratios, fallback selection, gradients and copy. It displays the proportions inside the editor, so typography and framing can differ slightly at viewport height caps.

## API and MongoDB

The existing authenticated admin endpoints remain in place. Mutations require an admin session and the existing CSRF cookie/header pair. Send `multipart/form-data` to `POST /api/admin/banner/create` and `PUT /api/admin/banner/update/:id`.

| Multipart field | Value |
| --- | --- |
| `desktop`, `tablet`, `mobile` | At most one JPEG, PNG or WebP each, up to 12 MB per file. The legacy file field `image` aliases `desktop`. |
| `description`, `title`, `subtitle`, `ctaLabel`, `altText` | Text. Create requires a description. |
| `objectPosition` | JSON object, for example `{"mobile":"35% 72%"}`. Each coordinate is 0–100%. |
| `removeImages` | JSON array of optional variants, for example `["tablet"]`. |
| `placement`, `order`, `status`, `hideTextButton` | Placement, 0–1000 display order, and booleans encoded as strings. |
| `startsAt`, `endsAt` | ISO 8601 with offset. Empty strings clear scheduling. The editor interprets input in the admin's local time. |
| `link` | JSON link object using the existing target types or `null` to remove it. |
| `version` | Optional current `__v` from the admin response to reject concurrent edits. |

Omit fields to retain them. Send only the image files being added or replaced. A multipart `image` URL is still accepted for eligible legacy records and non-homepage creation, subject to validation and ownership restrictions. Admin responses include asset storage keys and actual/original dimensions and byte sizes. The public list and detail endpoints return only public copy, resolved links, and the artwork URLs and dimensions. Inactive, trashed, upcoming and expired banners are excluded.

MongoDB keeps the existing `banners` collection. New optional fields are `images.desktop/tablet/mobile`, `objectPosition`, `altText`, `title`, `subtitle`, `ctaLabel`, `placement`, `startsAt` and `endsAt`. `image` mirrors newly saved desktop artwork and remains the original fallback on legacy documents.

## Storage, performance and cache behavior

- Sharp checks format and declared MIME type, rejects animated or corrupt uploads, enforces a 24 MP decode limit and an 8,192 px edge limit, corrects orientation, and strips metadata. Banner profiles cap both edges, preserve alpha and ratio, and encode WebP at quality 85 and effort 4. There is no server-side crop or enlargement. Proposed product, category, avatar and thumbnail profiles are available. Existing catalog and general callers retain their width-only 1200px limit and explicit quality.
- Upload processing and transfer are limited to two concurrent tasks per API process. Banner multipart intake also limits concurrent requests and accepts at most three files. Logs record the input/output bytes and dimensions, compression percentage, transform duration and transfer duration.
- New artwork uses `banner/desktop/`, `banner/tablet/`, or `banner/mobile/` with unique WebP keys and one-year immutable caching. The configured R2 public CDN serves the objects. Uploads use a conditional write and the existing S3-compatible client. [Cloudflare R2 S3 compatibility](https://developers.cloudflare.com/r2/api/s3/api/)
- Replacement uploads first and saves via a version-checked MongoDB update. Cleanup checks banner references, including trashed records, and homepage media references before deleting generated keys. Failed writes trigger cleanup of newly uploaded keys. A failed deletion or cache refresh records work in the existing `delete-banner-asset` jobs. A job that exhausts retries is logged and remains in the jobs collection. After resolving the cause, operators can set that specific failed job back to `pending` with `retries: 0`. The queue processes pending jobs on API startup. Historical URLs whose ownership cannot be verified are retained.
- The homepage uses native `picture` and R2 WebP. Its first image is discoverable in server HTML and receives high fetch priority. Other carousel slides mount their image after navigation. The carousel has arrows, pagination and touch support, with autoplay disabled and transition speed reduced to zero on request. The homepage frame caps height at 82% of the small viewport height from tablet up, with a maximum artwork width of 1920px. Dedicated artwork fills the frame without stretching. Hero fallback artwork is contained over the theme background. Category and promo placements keep their own frame sizes.
- Desktop falls back to legacy, tablet, then mobile. Tablet falls back to desktop, legacy, then mobile. Mobile falls back to tablet, desktop, then legacy. A failed request tries another available candidate, then leaves the gradient. The browser gets one WebP per device artwork. The existing Next config already bypasses its image optimizer and there are no extra generated resolutions or paid CDN transformations. [Next.js image art direction](https://nextjs.org/docs/app/api-reference/components/image#art-direction)
- Mutations invalidate the API banner cache and the Next homepage tag and update the existing storefront revision. Admin query invalidation refreshes banner lists and pickers. Banner metadata also uses a 60-second revalidation interval and a 5-minute Next hard expiry. Scheduled changes are checked on API reads and become visible on cached pages as caches refresh. Immutable image URLs change on replacement, so there is no CDN purge.

## Verification and release

Run `pnpm typecheck`, `pnpm build`, and API lint. The isolated integration test uses a disposable MongoDB database on loopback port 27128 and intercepts S3 requests, so it can check real Sharp output and inject storage failures without accessing any hosted bucket:

```sh
pnpm --filter api exec tsx scripts/verify-responsive-banners.mjs
```

For browser verification, run the same command with `--serve`. Start the storefront on port 3128 with `NEXT_PUBLIC_API_URL=http://127.0.0.1:5128`, and the admin on port 3129 with `NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:5128`. Run `pnpm --filter api exec tsx scripts/verify-banner-browser.mjs` with Chrome installed. The script checks the viewport matrix, breakpoint boundaries, network requests, image geometry, swipe and keyboard navigation, failure fallback and the admin crop/save workflow. End the fixture with Ctrl+C so it drops the disposable database.

No database migration or new environment variable is required. Verify existing R2 permissions include object put/delete, the storefront CSP permits the configured CDN, and the API and web share the existing `REVALIDATE_SECRET`. For remote cropping, confirm the CDN returns `Access-Control-Allow-Origin` for requests from the admin origin. Release the API first, then the storefront and admin. On rollback, revert the app versions and refresh the homepage cache. The previous storefront can read the current `image` URL. Keep the responsive editor closed during an API rollback so edits do not diverge from the stored device artwork.

## Change inventory

Added:

- `api/src/contracts/responsiveBanner.ts`, `api/src/contracts/bannerPresentation.css`
- `api/src/lib/imageOptimization.ts`, `api/src/lib/bannerAssets.ts`, `api/src/services/banner.service.ts`
- `admin-panel/components/banner/BannerArtworkEditor.tsx`, `admin-panel/components/banner/BannerCropDialog.tsx`
- `web/src/app/(sections)/BannerPicture.tsx`
- `api/scripts/verify-responsive-banners.mjs`, `api/scripts/verify-banner-browser.mjs`, this document

Updated:

- API config and models: `cloudflare.config.ts`, `swagger.ts`, `banner.ts`, `job.ts`
- API routing and controllers: `adminBanner.routes.ts`, `adminBanner.controller.ts`, `adminProduct.controller.ts`, `banner.controller.ts`
- API utilities: `bannerUrl.ts`, `cloudflare.ts`, `jobQueue.ts`, `uploadMiddleware.ts`
- Admin: `app/dashboard/banners/page.tsx`, `components/SingleImageUploader.tsx`, `hooks/use-file-upload.ts`, `lib/types/index.ts`, `tsconfig.json`
- Storefront: `BannerSlider.tsx`, `DefaultBanner.tsx`, `DynamicSections.tsx`, `PromoBannerSection.tsx`, `VideoSection.tsx`, `CategoryBanner.tsx`, `home-data.ts`, `types/product.ts`, `tsconfig.json`
