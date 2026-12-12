# Homepage sections restructure — plan

Status: implemented on 12 December 2026, on the local database. The production
database still has the old section types: run the migration there after a fresh
backup (see "Data migration").

## Why

The builder lists 15 section types. Many are the same section with another name,
and several labels are wrong:

| Stored type | Current label | What it really renders |
| --- | --- | --- |
| `product-slider` | "Product Grid (saved slider section)" | A Swiper product **slider** |
| `product-grid` | "Product Grid" | A product **grid** |
| `round-categories` | "Category Rail — Circles" | Category slider, round images |
| `square-categories` | "Category Rail — Squares" | Category slider, square images |
| `category-grid` | "Category Cards" | Category **slider** of picked items |
| `shop-by-category` | "Shop by Category" | Category **slider** with editorial halo |
| `products-tab` | "Products Tab" | Product grid built from search terms, no tabs |

An admin cannot tell layout (slider or grid) from source (catalog or picked items).
The same section has four type entries, and the names hide how they look.

## Target catalog

Five families cover the shop. Everything else stays as it is.

### 1. `category-section` — "Category section"

Replaces `round-categories`, `square-categories`, `category-grid`, `shop-by-category`.

| Option | Values |
| --- | --- |
| Layout | `slider`, `grid` |
| Style | `medallion` (round image), `tile` (square image), `card` (image with a label) |
| Source | `catalog` (all categories or all subcategories, in menu order) or `custom` (items picked in the admin) |
| Catalog level | `category`, `subcategory` — used when source is `catalog` |
| Limit | 4 to 12 items |
| Heading, eyebrow | optional text |
| View all link | on/off, with a link |

Rule: with `source = catalog` and level `category`, the rail shows top-level
categories only. It never mixes categories and subcategories.

### 2. `product-section` — "Product section"

Replaces `product-slider`, `product-grid`, `products-tab`.

| Option | Values |
| --- | --- |
| Layout | `slider`, `grid` |
| Source | `category`, `subcategory`, `new-arrivals`, `best-sellers`, `trending`, `featured`, `search` |
| Picked catalog item | category or subcategory picker; used by the two catalog sources |
| Search terms | comma separated; used by `search` |
| Limit | 1 to 16 |
| Heading, View all link | optional |

On mobile every layout is a slider with 1.4 cards visible, because a single
product card is too narrow in a grid.

### 3. `banner-section` — "Banner section"

Replaces `banner`, `promo-banner`.

| Option | Values |
| --- | --- |
| Mode | `slider` (several banners from the banner library), `single` (one promo image) |
| Banner picker | used by `slider` |
| Image, link, caption | used by `single` |

### 4. `reels-section` — "Reels section"

Three reel slots. Each slot: poster image, reel link (Instagram or YouTube), caption.

- Desktop: the three slots sit side by side and keep a 9:16 shape.
- Mobile: a slider, one card at a time, so the poster stays large.
- A click opens the reel link in a new tab. No video file is hosted.

### 5. `image-section` — "Image section" (new)

One large image, ratio 3:4, with optional eyebrow, heading, caption and link.

- Desktop: image is capped at about 720 px wide and centred.
- Mobile: image is full width and tall (3:4), so it stays the focus.

### Kept unchanged

`shop-by-price`, `why-choose-us`, `testimonial`, `marquee`, `about-story`,
`signature-edit`, `closing-cta`, `bento-grid`, `video`, `custom`.

## Admin builder changes

- The add-section list shows the five families above, then the kept sections.
  Each card states layout and source in one plain sentence.
- Every family gets its own config form: Category / Product / Banner / Reels / Image.
- The preview cards match what the website shows (real images and real product
  counts are not fetched, but the shape is right).
- Old saved sections still open and can be edited. Their saved type is shown as
  the family name plus the words "old format", and saving converts them.

## Storefront changes

- One component per family: `CategorySection.tsx`, `ProductSection.tsx`,
  `BannerSection.tsx`, `ReelsSection.tsx`, `ImageSection.tsx`.
- `DynamicSections.tsx` reads the new types and keeps a small map for old types,
  so a page saved before this change still renders.
- The merged components replace `CategoryRail`, `CategoryCardsSection`,
  `CategoryCardsRail`, `ShopByCategorySection`, `ProductRail`, `ProductGrid`,
  `ProductsTab`, `PromoBanner`.

## Data migration

A script converts the homepage document in the active database:

| Old type | New type and config |
| --- | --- |
| `round-categories` | `category-section` `{layout:"slider", style:"medallion", source:"catalog", level:"category"}` |
| `square-categories` | `category-section` `{layout:"slider", style:"tile", source:"catalog", level:"category"}` |
| `category-grid` | `category-section` `{layout:"slider", style:"card", source:"custom", items:...}` |
| `shop-by-category` | `category-section` `{layout:"slider", style:"medallion", source:"catalog", level:"category"}` |
| `product-slider` | `product-section` `{layout:"slider", ...source}` |
| `product-grid` | `product-section` `{layout:"grid", ...source}` |
| `products-tab` | `product-section` `{layout:"slider", source:"search", searchTerms:...}` |
| `banner` | `banner-section` `{mode:"slider"; selectedBannerIds}` |
| `promo-banner` | `banner-section` `{mode:"single"; ...}` |

- Dry run by default, `--apply` to write. Runs on the configured database.
- Run on the local database first, check the homepage, then on production after
  a fresh `pnpm backup:db`.
- `app/dashboard/home-page/types.ts` (admin) and the API schema enum get the new
  types. Old values stay in the enum for rendering, not for new sections.

## Seeded default layout

When the homepage document is empty, the site uses the code default. The seed
uses the same order, with the new types:

1. `category-section` — medallion, all categories
2. `banner-section` — slider
3. `product-section` — Necklace (slider)
4. `product-section` — Earrings (slider)
5. `shop-by-price`
6. `product-section` — Bracelet (slider)
7. `product-section` — Ring (slider)
8. `why-choose-us`
9. `testimonial`
10. `closing-cta`

`api/scripts/seed-ratnavya-homepage.mjs` currently seeds the old types. It gets
the new list. `api/scripts/seed-home-layout.mjs` (added this session) is removed
and its job goes back into that script.

## Docs to update with this work

- `docs/homepage-and-product-sku-seed.md` — section list and types.
- `docs/admin-catalog-orders-cache.md` — only if it lists section types.
- This plan, marked as implemented, with the final type names.

## What was checked

- `pnpm typecheck` in `web`, `tsc --noEmit` in `admin-panel` and `api`: pass.
- `pnpm build` in `web` and `admin-panel`: pass.
- Homepage rendered from the seeded local database, with one extra section of
  each new type, at 390 px, 768 px and 1440 px widths.
- The admin builder with a signed-in account was not checked: the test browser
  has no admin login.

## Commands

```bash
# Seed the default layout (dry run by default)
node api/scripts/seed-home-layout.mjs --confirm

# Convert saved sections to the new types (dry run by default)
node api/scripts/migrate-home-sections.mjs
node api/scripts/migrate-home-sections.mjs --apply
```

Both scripts use the database in `api/.env`. To convert production: point
`NEW_DB_URL` at production, run `pnpm backup:db`, then the migration dry run and
`--apply`.
