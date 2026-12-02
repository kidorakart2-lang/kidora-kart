# Ratnavya homepage seed and SKU cleanup

The storefront now reads `GET /api/website/home-page` and renders configured sections from the admin homepage editor. An empty or unavailable configuration falls back to the existing designed page. The editor and API support `product-grid` sections for showing more products without a carousel.

## Seeded production layout

The seed script selects the first active banner for a single-slide hero, up to four active image categories, and up to four active products for the editorial image grid. It also configures new arrivals and best sellers as product grids, a six-category product tab (earrings, necklaces, bangles, chains, pendants and rings), shop-by-price, store benefits and testimonials. The banner, category and product references are selected from the connected database at runtime.

On 2 December 2026, the production dry run reported 8 previous sections, 1 active banner, 4 usable categories, 4 products for the editorial grid, and 5 `TOY-` product SKUs with no collisions. A verified production archive was created at `backups/mongodb/production-2026-12-02T05-53-21-997Z-xSKrrZ.archive.gz`. Apply mode seeded 9 sections, changed those 5 SKU prefixes to `RAT-`, and confirmed no `TOY-` SKUs remain. The public homepage API then returned all 9 seeded sections.

## Running the script

`pnpm seed:homepage --production` is read-only and reports the proposed homepage layout, product/category availability, and SKU collisions. To apply future seed changes, first create a fresh backup with `pnpm backup:db --production`, verify the archive, then pass that exact archive to:

```powershell
pnpm seed:homepage --production --apply --backup=backups/mongodb/<production-archive>
```

The apply command refuses a missing, stale, wrong-environment, empty or invalid gzip backup. It stops before changing data if any target `RAT-` SKU already exists. It replaces the homepage section configuration with the seed layout and only rewrites product SKUs beginning with `TOY-`; it does not update orders or other catalog fields.

## Restoring the editorial homepage

`pnpm seed:homepage --production --restore-editorial` previews the restoration.
With an existing homepage it preserves section IDs, selections, visibility and ordering,
converts legacy product rails to grids, and adds missing story, category, signature,
brand strip and closing sections. With an empty homepage it seeds the complete design.
Apply with `--apply --backup=backups/mongodb/<fresh-production-archive>` after backup.

On 2 December 2026 the production configuration was empty. The restoration seeded
14 sections after backup `production-2026-12-02T06-42-55-633Z-G7VG9k.archive.gz`.
No TOY-prefixed SKUs remained. Product grids show five columns from the desktop
breakpoint and two on phones. Banner and testimonial carousels are retained.
