# Ratnavya — product page and purchase flow plan

Status: approved by the user on 12 December 2026. Work runs in the phases below.

## Goals

1. Admin can reorder the photos of each colour while creating or editing a product.
2. The product page is image first: no breadcrumb, no large empty detail block.
3. A purchase bar sits at the bottom of the product page on mobile, in place of the tab bar.
4. The static delivery line becomes a real "check delivery date" button that uses the saved location.
5. Numbers use a plain font, not the serif display font.

## Phase 1 — Admin colour photo reorder

- Replace the four fixed photo slots per colour with a sortable grid.
- Drag handle, cover badge on the first photo, remove button, add tile.
- Use the existing `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` packages. No new dependency.
- Keyboard and touch drag stay available.
- No API or database change. `colorGalleries[].images` order is already the source of truth.
- The first photo of the first colour is the catalogue cover, so a reorder changes the cover too.

## Phase 2 — Product page layout

- Remove the breadcrumb from the product page.
- Remove the "The details / Considered in every detail / Care, delivery & returns" block.
- Put a compact description directly below the purchase area.
- Reduce the vertical space between the purchase area and related products.
- Image first: the gallery is the top element and takes most of the first screen.

## Phase 3 — Purchase bar

- Hide the global bottom tab bar on `/product-details/*`.
- Show a product bar instead: price, colour swatches, Add to cart, Buy now.
- The bar is fixed, sits above the safe area, and does not cover the page footer.

## Phase 4 — Delivery check and saved location

- New `web/src/lib/deliveryLocation.ts`: read, save and clear the location in `localStorage`.
- Fields: `pincode`, `city`, `state`, `area`, `updatedAt`. No coordinates.
- The product page button opens a small sheet: use current location, or type a PIN code.
- Location detection reuses `detectLocation()`.
- The estimate comes from the public `POST /api/website/shipping/estimate`, using `cheapest.etd`.
- The date uses Asia/Kolkata and skips Sundays. If the courier gives no range, show a plain range.
- Checkout fills empty address fields from the saved location, then from the profile. Typed values are never overwritten.

## Phase 5 — Numbers in a plain font

- Add a `.font-numeric` utility in `web/src/app/globals.css` using Lato with tabular, lining numbers.
- Apply it to prices, dates, counts, PIN codes, SKUs and order IDs.
- Keep the serif font for headings and product names.

## Phase 6 — Checks

- `cd web && pnpm typecheck`, then a targeted `npx eslint`.
- Admin typecheck and lint.
- Manual check at 390px and 1440px.

## Out of scope

Product grids and cards, wishlist, image loading, auth, cart, checkout logic, payments, admin content editing, SEO metadata, SSR and ISR.

## Open point

"The details" block was named as the section to remove. If another block was meant, it can be swapped later.
