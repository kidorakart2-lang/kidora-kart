# Ratnavya product galleries and catalogue cleanup

Updated 30 November 2026. This plan covers the two remaining catalogue changes for the checkout release.

## Colour galleries

- Give each selected product colour an optional ordered gallery. In the product editor, upload photos to the product once, then choose which photos appear for each colour. The first selected photo is that colour’s cover. Allow changing the order, clearing a colour’s gallery, and previewing the assignment before saving.
- Store colour assignments by colour ID and validate that every selected colour and photo belongs to the product. Remove assignments when an admin removes their colour or photo. Reuse the existing R2 upload path and public CDN URLs.
- On the product page, change the cover, thumbnails and zoom to the matching gallery when the shopper selects a colour. Reset to the cover on a colour change. Use the product gallery when the colour has no assigned photos. Use the matching cover in checkout and in new order item snapshots.
- Check a product with two photographed colours, a product with no assignments, images uploaded during creation, save and reopen, colour or photo removal, keyboard and touch selection, and checkout thumbnails.

## Remove discontinued product fields

- Remove short description, sub-subcategory, material, weight, breadth, length, height, type, age ranges, featured, top rated, upsell and on-sale flags from the product schema and write contract. Remove their editor inputs, detail rows, product filters, search dependencies and API output. Keep the main description, category and subcategory, prices, stock, colours, price/quantity variants and image galleries.
- Use the full description for search and page metadata. Redirect former third-level collection links to their parent subcategory and omit those links from the sitemap. Keep catalogue discounts based on the actual price fields. Derive the delivery estimate from configured parcel assumptions. Staff enter the actual parcel dimensions and weight when booking in Shiprocket.
- Existing product documents can be read during rollout. Before purging obsolete fields from MongoDB or replacing their indexes, take a fresh production backup and run the catalogue migration in dry-run mode. Avoid using historical order snapshots as migration inputs.

The [checkout release plan](ratnavya-commerce-overhaul-plan.md) records separate staging and production gates for Meta WhatsApp, payment settlement, delivery and CDN migration.

## Implementation record — 1 December 2026

- Product schema, admin editor, storefront product page, cart and checkout quote now carry ordered colour galleries. The first assigned photo is used as the selected colour's cover. The admin API rejects colours outside the product and photos outside its saved/uploaded gallery.
- The listed retired fields are removed from the product model, admin editor, public product contract, product specifications, listing filters and catalogue search. Former third-level collection URLs redirect to the parent subcategory; the sitemap omits them. Shipping estimates use configured parcel assumptions because product weight is no longer collected.
- `api/scripts/verify-catalog-fixture.ts` checks saved colour covers, fallback photos, rejected foreign references and the 10 unit cart limit against an isolated local MongoDB database. This does not verify R2 timing or real device behaviour.
- Existing MongoDB documents still require a separate field purge after the compatible API is deployed. Run `pnpm catalog:migrate` for a dry-run report. Before applying to the selected environment, run `pnpm backup:db` (or `pnpm backup:db --production`), verify the archive, then run `pnpm catalog:migrate --apply --backup=backups/mongodb/<archive>` with `--production` when appropriate. The apply command removes only the listed product fields and their obsolete indexes; it does not touch order snapshots.
- The same dry-run reports legacy `TOY-` SKU values and any `RAT-` collisions. The apply mode changes only the product SKU prefix after a fresh environment-matched backup and refuses to proceed if a target SKU already exists. Do not apply the production migration until the report has been reviewed and a restore-ready backup is available.
- Keep publication pending until staging verifies R2 upload/save/reopen, colour changes on real touch devices, a complete authenticated checkout and production credentials. No production catalogue purge was run as part of this implementation.
