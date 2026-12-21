# Offers, promo codes and variant images — plan

Updated 18 December 2026. This plan covers the client's promotions upgrade and the variant image request.

## What exists today

- `Promotion` (API) has one code per campaign. It is a fixed rupee or a percentage discount. It supports scope by customer, product, variant and category, start and end dates, total uses and uses per customer, and a "discoverable" flag. The quote applies a code only when the shopper types it. Discoverable codes are listed in checkout as offers.
- The older `Coupen` model is kept for old data only.
- Delivery is free at ₹500 or more (`freeDeliveryThresholdPaise: 50_000`), else ₹50.
- The homepage marquee strip is a fixed list of four lines in code. It is white and only shows as a homepage section.
- Product variants (`Buy Now` packs) have name, quantity, price and MRP. They have no image. Colour galleries already support upload, order and cover photos.

## Client requests

1. First-order discount. Admin picks 5%, 10% or 15%. It applies by itself in cart, checkout and on the product page. Guests see it. After login, a shopper who already has an order does not get it.
2. Category quantity offers, set per category:
   - Buy X, get Y free. Example: earrings, buy 2 get 1 free.
   - N pieces for a fixed price. Example: any 3 rings for ₹399.
   - The offer applies by itself when the cart has enough units from that category. No code is typed.
3. Promo codes: one use per customer, global to all shoppers, auto-applied when eligible. Works in cart, checkout and product detail.
4. Free delivery on orders of ₹499 or more.
5. A black scrolling line of text above the header, like a banner. Admin adds and edits the lines. It runs on every page.
6. Optional image for each product variant. Admin uploads one image per variant. The product page, cart and order show it when that variant is selected.

## Rules

- One discount at a time. A typed code wins over an automatic offer. If no code is typed, the best eligible automatic offer applies. Offers do not stack.
- Compare the final payable amount including delivery before showing or applying an offer. A discount that loses free delivery and raises the total is ineligible.
- Automatic offers are `Promotion` documents with `discoverable: true` and no code needed. Staff can pause, archive or date them.
- A `first_order` offer is checked on the server at quote time: no earlier order exists for that user (any order that is not cancelled). Guests are eligible until they sign in and check out.
- Category offers match cart lines by product category. Buy X get Y frees the cheapest units in each complete group. The N-for-price offer groups the most expensive units, so the shopper gets the largest saving the rule allows.
- All money stays in integer paise in the API. The storefront shows rupees.
- Order creation keeps the existing reserve/redeem path. An auto-applied offer is stored on the order the same way a typed code is.
- Promotion reservation and order creation require a MongoDB replica set transaction. On standalone MongoDB, discounted checkout fails with a retryable service error instead of bypassing use limits. Run local checkout integration against a single-node replica set.
- Saved variant IDs stay stable when staff edit a variant photo, name, or price. New variants receive new IDs; removed variants may invalidate existing scoped offers.
- Variant images use the existing upload path and CDN URL. A wrong or missing image falls back to the colour or product image.

## API changes

- `Promotion` model: add kinds `first_order`, `buy_x_get_y`, `bundle`. Add `buyQuantity`, `freeQuantity`, `bundlePricePaise`. `code` becomes optional for automatic offers (generated hidden code `AUTO-<id>` so the unique index holds).
- `promotion.service.ts`: new calculation branches. `checkoutPromotions` picks the best automatic offer when no code is given. Return `autoApplied` on the applied offer.
- `checkoutQuote.service.ts`: keep the best-offer flow and expose `promotion.autoApplied`. Bump `COMMERCE_POLICY` version and set the free-delivery threshold to `49_900` paise.
- New public endpoint `GET /api/website/offers` returns active automatic offers (first-order and category quantity offers) so product pages and the cart can show them. For signed-in users the first-order offer is dropped when they already ordered.
- Admin promotion routes: accept the new kinds and fields. Keep validation strict.
- Product model and admin product controller: variant `image: String`. Validate it is an uploaded URL for this product.

## Admin changes

- Promotions page: kind selector with the three new kinds. Fields for X, Y and the bundle price. A category picker replaces the raw category id input. Clear labels: "First order only", "Buy X get Y free", "N pieces for a fixed price". The list shows what each campaign is.
- Settings page: a marquee editor. Lines list, enable switch, background is black. Saved in store settings.
- Product form: an image upload for each variant row, with preview and remove.

## Storefront changes

- Announcement bar: a black strip above the header, read from settings, with the scrolling animation. Pauses when the user prefers less motion.
- Product page: show matching automatic offers under the price. Example: "First order: 10% off" and "Buy 2 get 1 free on Earrings".
- Cart: show the automatic offer and the discount it gives, using the server quote.
- Checkout: already lists offers. Show auto-applied offers as applied, and show the typed code path unchanged.

## Checks

- API unit checks with a local database: first-order eligible and ineligible, buy X get Y saving, bundle saving, one-use-per-customer code, auto-apply best offer, free delivery at ₹499.
- Run `pnpm --filter api run test:offers` for isolated local regression checks. The script refuses non-local MongoDB and drops only its own temporary database.
- Manual: admin creates each offer kind, product page shows it, cart shows it, checkout applies it, order stores it.
- Manual: marquee text edit shows on the storefront.
- Manual: variant image upload, save, reload, product page shows the image on selection.

## Not in this plan

- Stacking several discounts.
- Per-user coupon wallets for the old `Coupen` model.
- Gift cards.
