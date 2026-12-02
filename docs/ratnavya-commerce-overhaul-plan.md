# Ratnavya checkout and storefront overhaul

Updated on 30 November 2026 after reviewing the working tree based on `5663ead` and checking the deployed storefront and API. The 29 November catalog and backup evidence remains in the CDN section.

Email sender routing and production delivery behavior are documented in [email senders and delivery](email-senders-and-delivery.md). Account emails use `accounts@ratnavya.in`, order emails use `order@ratnavya.in`, and support/admin mail uses `help@ratnavya.in`; production verification remains dependent on Resend domain and secret configuration.

Homepage API rendering, the 2 December 2026 production section seed, and the backup-gated SKU migration are documented in [homepage and product SKU seed](homepage-and-product-sku-seed.md).

The [product variant and catalogue plan](ratnavya-product-variant-plan.md) covers colour-specific galleries and the product fields being retired.

## Scope and decisions

| Area | Planned behavior |
| --- | --- |
| Checkout sign-in | Shoppers can browse, build a cart and review checkout while signed out. Placing an order prompts them to sign in with a mobile number and WhatsApp code or with Google. A successful sign-in resumes the same order attempt automatically. |
| WhatsApp OTP | Use the Meta WhatsApp Business Platform Cloud API as the delivery channel. Ratnavya verifies codes and creates the session. |
| Phone-only accounts | Show a toast and a persistent account security reminder in Profile inviting the shopper to add their Gmail through Google. Linking is optional for purchase and tracking. |
| Track by number | Ask permission before sending the WhatsApp verification code. Verifying it signs the shopper into the account associated with that number and opens the orders they own. |
| Delivery estimate | Keep one estimated delivery date from Shiprocket. Prefer a serviceable Delhivery or XpressBees option with a usable date. Use another serviceable courier’s date only when neither preferred carrier has one. |
| Delivery charge | This plan assumes Ratnavya absorbs courier costs. New orders have a ₹0 customer delivery fee. Keep fulfillment costs separate in admin reporting. |
| Online payment | Charge the full final total. Remove the automatic discount tied to online payment. Existing catalog and properly applied promo discounts still count. |
| Cash on delivery | Collect ₹50 through Razorpay before confirming the order. The courier collects the remaining balance on delivery. The ₹50 counts toward the total. |
| Promotions | Admin can target shoppers, products, both together, or the public. Every code can have its own discount, dates and usage limits. Show eligible offers in checkout and let the customer apply one. |
| Quantity cap | Treat 10 as the maximum physical units of one product per cart and per order. Count all its colors and variants together. Stock can impose a lower maximum. Ten different products can each be bought within their own limits. |
| Fulfillment | Admin creates the shipment directly in Shiprocket and records the shipment and payment details in Ratnavya. |
| Hosting | `https://ratnavya.in` for the storefront, `https://api.ratnavya.in` for the API and `https://cdn.ratnavya.in` for public R2 images. |

The delivery fee, fallback carrier interpretation and per-product meaning of 10 are planning assumptions. Confirm them when accepting the specification for implementation.

## What is in the working tree

| Surface | Status on 30 November | Remaining work |
| --- | --- | --- |
| Deployment | The latest work is in local changes on top of `5663ead`. `/api/website/checkout/config` returns 404 on both live hosts and `/order-track` redirects a signed-out visitor to `/login`. The legacy OTP capability reports `required: false`. | Treat local source and deployed behavior as separate. Verify the release SHA and read routes after deployment. |
| Order contact | The updated order controller accepts blank receipt email and signup, login and tracking have new phone inputs. Signup still needs email and password, and mobile login still uses a password. | Add a real phone-only identity with WhatsApp OTP and verify receipt and admin views for absent email. |
| WhatsApp and tracking | The working tree adds a phone lookup component and endpoints using the checkout OTP proof. Delivery is still 2Factor.in or a local test file. The lookup returns guest results without creating a session. | Add Meta and normal session creation. Open the public tracking entry, scope details to account ownership and replace blanket phone matching. |
| Order authorization and resume | Checkout still calls guest order creation and Razorpay paths, with no saved intent that Google or mobile sign-in can resume. | Gate new submission and resume the same reviewed checkout after sign-in. Keep scoped access for existing guest purchases. |
| Quote and COD | New policy, quote endpoints, paise snapshots and a web client are present. The quote computes a ₹50 COD advance and ₹0 customer delivery fee. Active checkout still calls the old order handlers and the old money logic. | Wire checkout and submission to the verified quote, use stored amounts for payment and reconcile old orders by version. |
| Shiprocket | The active checkout still renders courier information and recalculates shipping charges. The new quote returns `delivery.status: "not_checked"`. | Connect a date-only ETA path with carrier preference. Move fulfillment to manual booking. |
| Promo codes | The quote rejects promo codes explicitly. The legacy `coupens` model and read routes remain. Production had zero records in that collection on 29 November. | Add promotion admin, discovery, reservation and redemption to the new quote and settlement. |
| Cart limits | The new quote aggregates physical units across colors and checks the 10-unit cap. Existing cart mutations, Buy Now and order routes still have their own validations. | Share cap and stock validation across those entry points before enforcing the release rule. |
| Product and navigation | Local Chromium verified one title below the gallery at 360, 390 and 430 px. Opening the tested desktop menus at 1024, 1280 and 1440 px added no document width with a reserved scrollbar gutter. The product page still had 4–5 px of horizontal overflow in the mobile check. | Keep the working layout changes, resolve the remaining mobile overflow and repeat the checks on the deployed build. |
| Auth popups | The global login modal was unmounted and reviews use an explicit sign-in link. The global phone modal and legacy Google handoff remain. | Finish phone prompt and OAuth cleanup. Offer sign-in at checkout submit, Profile and Track Orders. |
| CDN | Both local Next configs set `images.unoptimized` and the storefront CSP allows the CDN. The local optimizer is disabled as configured. The deployed storefront still rejects a CDN image sent through its old optimizer. | Verify that the deployed apps load both approved hosts directly before rewriting database URLs. |

API and admin type checks passed. Storefront type checking currently fails at `web/src/lib/home-data.ts:139` because `null` is returned where a testimonial array is required. A local quote fixture using stubbed storage verified ₹1,200 online, ₹50 now and ₹1,150 later for COD, and rejection above 10 aggregate units across two colors. It also confirmed that the quote currently returns no ETA and declines promo codes. The live review used public pages and read endpoints. Real sign-in and order settlement remain staging checks.

## 1. Checkout sign-in and automatic resumption

### Mobile flow

1. **Review checkout.** Open with a product thumbnail, item count, line details and total. Collect the required recipient name, shipping contact and address. Prefill locality, city and state from PIN and keep manual corrections. Email stays optional for a receipt. A verified account number can prefill shipping contact, which remains separate from buyer identity.
2. **Place order.** Show a normal button with the amount being paid, including the ₹50 COD split when chosen. If signed out, save the intent and show `Continue with WhatsApp` and `Continue with Google` in a checkout-specific view. Request permission before starting the WhatsApp code. A shopper already signed in can submit directly.
3. **Resume automatically.** After either sign-in, restore the intent, verify the session and continue the same reviewed submission once. Complete any still-missing address fields. Revalidate price, inventory, delivery and promo eligibility. An expired or changed quote needs a fresh review. Preserve the same attempt key across login and retry.
4. **Pay and confirm.** With unchanged accepted terms, create or reuse the pending order and open the matching Razorpay payment. If the browser requires a user gesture after OAuth, show `Continue to payment` on that existing order. Require a verified capture or COD advance for confirmation. Show the reference, product summary, amount paid and balance owed. Email the receipt when an address was supplied.

At 320–430 px, use one column with the product summary and actions on the same content edges. Use the existing product images, typography and colors. At desktop widths, place the step form and order summary in two columns. Preserve current form progress on reload, WhatsApp retry, browser Back and payment cancellation. Keep the edit and error controls reachable with the mobile keyboard and at 200% zoom. Use real buttons and field labels, focus the first invalid field, and announce verification and payment feedback.

### Session, profile and order tracking

- Keep one draft per cart or Buy Now flow, associated with an opaque checkout session before login. Bind the saved submission to the same browser and claim it once into the authenticated account. Treat Redux and browser storage as UI state. Use the server session to decide who can place or resume an order.
- Use Meta WhatsApp Cloud API to deliver authentication codes. Replace the two current channels, 2Factor.in and the file-based delivery. Reuse the useful rate-limit and challenge-expiry logic after separating it from order creation. If WhatsApp is unavailable, preserve the draft and offer Google sign-in.
- Issue the same customer session after WhatsApp OTP at checkout, login or Track Orders. Create or find one canonical verified phone account transactionally. Give number-only accounts a nonblocking `Add your Gmail to secure your account` toast and a Profile reminder with an explicit Google linking action.
- Let signed-out users reach the Track Orders entry page. After they enter their number, show the WhatsApp consent message and `Send WhatsApp code` button. On success, sign them in and list only their account’s orders and explicitly authorized legacy guest orders.
- Remove new guest order submission when the new storefront and API switch together. Preserve order-scoped access, payment completion, refunds and support recovery for existing guest orders. A verified shipping recipient number alone cannot claim past orders or another account’s records.
- Complete optional email handling in order snapshots, receipts, refunds, Razorpay prefill and the manual fulfillment flow. Send email only when a valid receipt address is supplied. Account recovery through Gmail remains separate from checkout receipt entry.

The detailed provider setup, OTP contract, account linking, tracking access and legacy migration are in the [checkout and sign-in plan](ratnavya-checkout-auth-plan.md). Reuse and consolidate `Checkout.tsx`, `ShippingAddressForm.tsx`, `checkoutService.ts`, the Google callback, `MobileOrderLookup.tsx` and the checkout, user and order controllers.

## 2. A single quote and order contract

Finish the existing server quote module for cart or Buy Now and use it to save the order. Allow signed-out review and quotation. Require a valid customer session to submit new orders. Keep a compatibility path for customers completing payment on legacy guest orders.

| Data | Contract |
| --- | --- |
| Cart lines | Accept product, color and variant IDs with requested quantities. Resolve authoritative product price, variant pack size, current stock and eligible promotion lines on the server. |
| Quote identity | Return a quote ID, checkout version, expiry and a public policy version. Bind the quote to the session, current lines, chosen promo, delivery PIN and available payment methods. |
| Quote display | Return item names, thumbnail URLs, labels, quantities, currency and amounts, plus a plain delivery date or unavailable state. Keep provider details internal. |
| Submit | Accept quote ID, selected payment method and idempotency key. Revalidate price, stock, address, usage and policy. Return the existing order for an exact retry. If reviewed terms changed, return updated values for confirmation. |
| Order snapshot | Persist selected items, calculated totals, matched promo, delivery estimate, payment method, amounts collected or owed and pricing version. Use snapshot values in receipt, admin, refund, confirmation and tracking views. |

Use integer paise for arithmetic. Keep a presenter for older rupee records and stamp the new pricing version only on orders created from the accepted quote. The current working order controller stamps the policy version while still using the old calculation, so version readers need an explicit legacy distinction before rollout. Convert to rupees only for display. Authoritative money fields for new orders include `subtotalPaise`, `promoDiscountPaise`, `giftWrapPaise`, `deliveryFeePaise`, `totalPaise`, `dueNowPaise` and `dueOnDeliveryPaise`. Store the method chosen at order creation. A subsequent payment request uses the order’s stored amount and method.

Use a single idempotency rule with a unique database constraint on checkout scope and attempt key. An exact repeat returns the same price and order. A changed payload returns a clear conflict. Finalize Razorpay capture, order confirmation, stock and promo consumption through one guarded transition. Choose MongoDB transactions or an equivalent conditional write with durable recovery. On a failed reservation, release allocations consistently or reconcile captured money before reporting success.

Use existing `GET /api/website/checkout/config` and `POST /checkout/quote` for public rules and reviewed amounts. Add a draft or intent endpoint for signed-out resume and an authenticated `POST /checkout/submit` for the idempotent order and payment intent. Attach quotes and intents to a browser-owned draft or authenticated customer. The existing `quoteId` field records a reference, so add a server check that loads, revalidates and applies that quote. Financial UI should consume one quote response on both desktop and mobile.

Return stable error codes for `ADDRESS_INCOMPLETE`, `SIGN_IN_REQUIRED`, `PRODUCT_LIMIT_EXCEEDED`, `PRODUCT_UNAVAILABLE`, `PROMO_NOT_ELIGIBLE`, `PROMO_LIMIT_REACHED`, `QUOTE_CHANGED`, `DELIVERY_UNAVAILABLE` and `PAYMENT_PENDING`. Render each error at the related step and preserve valid details.

## 3. Delivery estimate and manual shipment creation

### Checkout uses Shiprocket for the delivery estimate

- Isolate an ETA module behind one read-only function. It accepts a configured pickup PIN, delivery PIN, normalized parcel inputs and payment mode when serviceability depends on it. Use the existing Shiprocket serviceability call and strip its response down to what the estimate needs. Keep rate, charge, courier card, courier logo and shipping options out of checkout. [Shiprocket serviceability documentation](https://apidocs.shiprocket.in/?version=latest)
- Use the selected pickup PIN in admin store settings with a validated environment fallback. Calculate the weight from the same normalized physical units used at checkout. Keep product or packing weight as operational data. Move the 500 g provider minimum, unknown-weight handling and any default packaging dimensions to the ETA policy. Admin enters actual packed weight when creating a shipment.
- Map Delhivery and XpressBees service variants to carrier groups using IDs verified in the account and a small normalized name fallback. Inspect actual account responses for preferred-carrier names and IDs before configuring the allowlist. Among usable preferred results, choose the earliest date with a stable tie-break. If neither preferred carrier has a usable date, pick the earliest usable date among serviceable alternatives. Courier price has no role in the selection.
- Parse provider date formats strictly and store a calendar date in IST. If only a transit-day estimate exists, derive a date only with an explicit dispatch and cutoff policy. Show an estimated date as an estimate. Refresh it for a changed PIN, item set or stale result, and persist the value and source at order confirmation.
- Separate `available`, `unserviceable` and `temporarily unavailable`. Block an explicitly unserviceable PIN. For timeout or missing date, show a retry and keep the address. Use a clearly stated manual delivery policy only if the business approves proceeding without a provider estimate. Never infer an exact date from a failed request.
- Verify serviceability for the selected payment method. If prepaid is available but COD collection is unavailable at the PIN, leave online payment enabled and explain the COD restriction. Apply preferred-carrier selection within the couriers that support the selected mode.
- Debounce PIN lookups, cancel stale requests, and keep ETA caching server-side by pickup PIN, destination PIN, parcel inputs and mode. Cache positive availability briefly and transient errors for a shorter duration. Keep identifiers, OTPs, address text, promotions and payment data out of shared caches.

### Admin creates the shipment

1. Provide a fulfillment-ready order view with recipient, verified phone when available, address, item lines, order ID, assigned estimate and amount to collect. Highlight the balance on delivery.
2. Admin enters the shipment in Shiprocket and records the resulting Shiprocket reference, AWB, tracking link and dispatch date back in Ratnavya. Prepaid orders expect ₹0 collection. COD orders expect precisely the stored balance after the ₹50 advance. Verify the manual dashboard workflow for collecting that specific balance before releasing COD. [Shiprocket manual order flow](https://support.shiprocket.in/support/solutions/articles/152000000695-how-to-create-an-order-in-shiprocket-)
3. Add explicit admin actions to record shipment, delivery and COD collection. Require an authorized operator and record actor, timestamp, reference and before/after state. Validate tracking links and AWB values. Show a saved tracking link in order details once recorded.
4. Retire Ratnavya’s Shiprocket booking, label, invoice, pickup, cancel and RTO actions after staff can use the manual flow. Handle cancellation and returns in the appropriate dashboards and record the outcomes in Ratnavya. Keep Razorpay refund actions available. Preserve historical tracking and payment records and decide how to finish shipments already dependent on provider callbacks before removing the callback.
5. Split internal fulfillment cost from `pricing.shipping`. Shipment updates can record an internal courier invoice amount while the customer’s receipt stays fixed. Do not pass a later courier cost or surcharge into the already accepted order total.

The main touch points are `api/src/lib/shiprocket.ts`, `api/src/controller/web/shiprocket.controller.ts`, `api/src/routes/web/shiprocket.routes.ts`, `api/src/controller/web/order.controller.ts`, `admin-panel/app/dashboard/orders/Orders.tsx`, `web/src/lib/useShippingEstimate.ts`, `web/src/components/checkout/ShippingAddressForm.tsx`, `web/src/components/comman/OrederSummery.tsx` and the tracking UI.

## 4. Payment, ₹50 COD advance and refunds

| Example after promo and gift wrap | Pay now | Pay on delivery | Order total |
| --- | ---: | ---: | ---: |
| ₹1,200 order, online | ₹1,200 | ₹0 | ₹1,200 |
| ₹1,200 order, COD | ₹50 | ₹1,150 | ₹1,200 |
| ₹1,200 order with ₹200 promo, COD | ₹50 | ₹950 | ₹1,000 |
| ₹50 order | ₹50 online | ₹0 | ₹50 |

- Eliminate `AUTO_DISCOUNT_THRESHOLD` and `AUTO_DISCOUNT_PERCENT` from the new order version and remove the checkout copy that promises online savings. Preserve catalog selling prices. Apply eligible promo discounts before calculating the COD balance.
- With a total greater than ₹50, COD uses `dueNowPaise = 5000` and `dueOnDeliveryPaise = totalPaise - 5000`. The two amounts add up to the order total when it is confirmed. With a total of ₹50 or less, use full online payment when the gateway supports the amount. Decide explicitly how a ₹0 order is confirmed before allowing promotions that can produce one. Validate the gateway’s current minimum and the permitted precision of manual COD collection in staging. [Razorpay order amount contract](https://razorpay.com/docs/api/orders/create)
- Enforce the low-total rule in the quote and submit paths. The current local split helper caps the COD advance at the total even when it is below ₹50. The quote also needs to drive the real Razorpay request, which still reads the older order amounts.
- Replace the swipe interaction in `PaymentOptions.tsx` with normal buttons. Use copy such as `Pay ₹1,200 online` or `Pay ₹50 now` with the balance shown as `₹1,150 due on delivery`. Display the same split in the receipt, order tracking, email and admin fulfillment view. Treat a charged advance as money received, not as a second line added to the total.
- Separate payment state from shipping state. A confirmed COD order can be advance paid with a balance due. Mark the remaining amount collected only with a manual collection or remittance record. Track COD collection and remittance independently. Represent gateway refunds and any after-delivery refund of collected cash separately so the total refunded reflects real money.
- Let the server create Razorpay orders from the amount snapshot. Verify the raw webhook signature, provider order ID, INR currency and exact captured amount. Deduplicate events and make client verification, webhook completion and admin reconciliation call the same transition. Permit one settlement and one stock change even when notifications arrive together or out of order. Preserve existing in-flight payment amounts and callbacks. [Razorpay webhook verification guidance](https://razorpay.com/docs/webhooks/validate-test)
- For expiry, failed capture or cancellation, distinguish an unpaid attempt, an advance already captured, and a full payment. Cancel or refund only the amount actually captured in Razorpay, net of prior refunds. Apply the published cancellation and returns policy to the advance and record any separate cash refund. On payment timeout, show a pending state and reconcile before opening a new charge.

Review customer and admin recovery separately, including `createRazorpayOrder`, `retryPayment`, `verifyPayment`, `handlePaymentCaptured`, `syncStuckPayments`, admin pending-payment confirmation, refund updates, email and receipt builders. Remove or redirect any plain COD confirmation route that could bypass the advance for new orders.

## 5. Promotions

### Rules the admin can configure

Keep eligibility separate from the discount and usage rules so admin can combine them without creating a new promotion type for every case.

| Rule | Options and examples |
| --- | --- |
| Audience | Everyone, one selected customer, or a selected list. Customer selection uses an account ID or a verified phone identity. |
| Product scope | Whole order, one product, multiple selected products, or an explicitly selected variant or collection if enabled. Redeeming a code requires meeting both its product and account rules. |
| Combined scope | A reward for customer A on product X requires both customer A and product X. Customer A can also receive a cart-wide code. Product X can have a public code with no customer restriction. |
| Discount | Fixed rupees off or a percentage off eligible merchandise. Configure a maximum percentage discount in rupees and a minimum eligible merchandise subtotal where needed. |
| Usage | Unlimited, a fixed campaign-wide count, a limit per verified shopper, or both. A one-time reward is a limit of 1 for the chosen audience. |
| Availability | Draft, scheduled, active, paused, expired or archived. Store UTC timestamps and show release dates in IST. |
| Exposure | Show eligible offers automatically or allow entry only. This controls discoverability, while the same rules govern redemption. Public visible codes may appear once cart eligibility is known. |
| Payment rules | New promos work for both prepaid and COD by default. Checkout has a common price calculation. Any later payment-method restriction requires an explicit rule and matching customer copy. |

Support cases like these in the promotion editor and staging acceptance tests.

| Code example | Scope | Limits |
| --- | --- | --- |
| `WELCOME100` | Public, ₹100 off the order | 200 total uses and one use per verified shopper |
| `RING15` | Public, 15% off selected ring products | 50 total uses, optionally ₹120 maximum discount |
| `CUSTOMER200` | One shopper, ₹200 off the order | One use for that shopper |
| `NECKLACE50` | One shopper and one selected necklace, ₹50 off eligible lines | Two uses for that shopper |
| `WEEKEND10` | Public, 10% off selected collection | Active only between two dates and capped across the campaign |

### Admin workflow

1. Add a Promotions page and permission with list, search, details, creation, pause and archive. Show status, start and end, audience summary, eligible products, discount, reserved count, used count and remaining capacity. Mask phones where displayed and use existing customer and product search UI when practical.
2. Use separate inputs for audience, eligible products, discount and use caps. Normalize code case and whitespace and keep the normalized code unique. Validate time windows, positive money values, allowed percentage bounds, limits, customer/product IDs and disabled products. Preview a rule against a fixture cart and shopper before activation.
3. Keep a promotion’s version or snapshot when an order uses it. Audit edits, activation, pause and archive. Pausing blocks new reservations. Existing paid or reserved orders follow their recorded terms and expiry policy.

### Eligibility, display and redemption

- Offer discovery calls the same server module as code validation and checkout submission. A public code can be discoverable from the cart. A customer-only code appears after sign-in when the account meets the campaign’s audience rule. Requote after sign-in and request review if the selected code or payable amount changes.
- Key per-person caps to the stable customer account and its verified identifiers. Phone and Google sign-in must use the same counts once both are on one account. Define how verified identity changes affect campaigns. Keep code eligibility separate from historical order access.
- Show eligible offers with their terms, expected saving, expiry where useful and an apply control. Allow the manual code field for unlisted codes. Use one code per order by default. Remove or revalidate the applied code when lines, identity, date or quote change and explain the reason. Show products the discount applies to in the final total.
- Calculate a product-scoped discount on the eligible lines only. Cap the discount to their subtotal and apply a single rounding rule in paise. Allocate the discount deterministically across eligible lines so a partial refund can account for it. Decide whether a fixed ₹ amount applies once per order or once per unit in the admin UI. Start with once per order and define any per-unit option explicitly.
- Add a promotion collection with unique normalized code, version and rule fields. Add a usage ledger keyed by campaign and checkout attempt or order, with identity key, lifecycle state, reservations, expiration and redemption timestamps. Add the supporting indexes and keep regular eligibility queries bounded.
- The quote can show current eligibility. Authenticated order preparation reserves capacity atomically against global and per-shopper limits, including concurrent requests. Captured prepaid or the accepted COD advance consumes the reservation once. Cancel or expire unpaid attempts through a reconciler that releases capacity. Decide how long a pending or late gateway payment can still use a reservation. A later capture either honors its valid reservation or takes a deterministic refund and review path.
- Store the applied code, promotion ID and version, discount, and its per-line allocation on the order. Review and refund use that snapshot. Set an explicit policy for whether a refunded or cancelled paid order restores a use, with one auditable decision per campaign or default. Avoid reopening previously exhausted codes by mutating history.

Existing surfaces include `api/src/models/coupen.ts`, `api/src/controller/web/coupen.controller.ts`, `api/src/routes/web/coupen.routes.ts` and the placeholder coupon state in `Checkout.tsx`. Replace the legacy lookups as the new checkout rolls out. Retain historical discount fields for existing orders.

## 6. A 10-unit product limit everywhere

Use the physical product ID as the aggregation key. The allowed units for a product in one cart or order are the lesser of `maxUnitsPerProduct` and sellable stock. Count a pack by the quantity it represents. A six-piece pack plus four singles reaches 10 even if they are separate colors or lines.

| Entry point | Implementation |
| --- | --- |
| Product page and buy controls | Use remaining allowance and stock. Show the maximum and disable increases at the limit. Hide or disable an oversized pack with an explanation. |
| Product cards, quick add and wishlist | Route add actions through the same cart command and surface the same limit message. Check both existing lines and the requested addition. |
| Guest cart and Buy Now | Maintain the limit in local state and revalidate every submitted line on the server. Normalization includes persisted carts created before the change. |
| Signed-in cart add and update | Validate integers, product status, variants, stock and aggregate quantity. Use an atomic mutation or optimistic version check and retry so concurrent adds can’t both take the last unit. |
| Sign-in or cart merge | Merge guest and account items through the authoritative checks. Keep eligible lines and show which lines need reducing. Preserve the shopper’s selections until synchronization is acknowledged. |
| Quote and order creation | Resolve and aggregate all pack and color lines before pricing and stock allocation, for both direct and cart flows. Reject invalid quantities before taking payment. |
| Payment retry and admin | Retry an accepted order from its original snapshot. Apply the limit to newly edited or created order lines and admin variant configuration. Preserve historical orders. |

Return the same structured limit error across the storefront. Include product, requested units, units already selected and remaining allowance so each view can explain the fix. Let existing carts show invalid quantities and allow reductions or removals. Avoid silent deletion or silent quantity decreases. Stock checks and settlement use the same aggregate so cross-color inventory cannot be oversold.

Refactor `api/src/services/cartValidation.service.ts` and `api/src/controller/web/cart.controller.ts` together. Update `api/src/models/cart.ts`, `web/src/redux/features/cart.ts`, `web/src/lib/syncGuestData.ts`, `ProductCard`, `VerticalProductCard`, `ProductDetail`, `ActionButtons`, `QuantitySelector`, `CartItemRow` and the order API. Keep scarce-stock display thresholds separate from the purchase limit.

## 7. Navigation, mobile product page and account entry

### Desktop mega-menu

- Replace the viewport-width centered panel with a bounded panel anchored to the full header or navigation band. Use available width on the containing element, safe padding at both edges and bounded widths for compact and Pages panels. Let text columns shrink with `min-width: 0` and wrap long category names. Keep vertical scrolling inside long menus.
- Keep the existing category rail and images. Preserve hover delay, click, focus order, Escape, outside click, keyboard access and mobile drawer behavior. Reuse the same content data and avoid a global overflow clamp that hides the symptom and can clip focus or sticky content.
- Test every menu at 1024, 1280 and 1440 px, short and long pages, with space reserved for scrollbars and under zoom. Test arrow or Tab movement between links as implemented, long labels and any visible dropdown images. Acceptance is no increase in document scroll width when a menu opens.

### Mobile product page

- Make the order on small screens breadcrumbs, gallery, product name, variant and price, then actions and details. Keep the visual desktop arrangement unless a separate design change is approved. Use one semantic `h1` and a responsive layout so duplicate titles don’t enter search, accessibility or analytics output.
- Preserve the cover image, zoom, thumbnail controls, image aspect ratio and alt text. Keep the name visible directly below the gallery even when a product has a long name, no thumbnails or an unavailable variant. Recheck 320, 360, 390 and 430 px, including long names, different cover crops and the sticky action bar.

### Account actions

- Preserve the local review sign-in link and unmounting of `LoginModal`. Remove the remaining global phone prompt and provide direct phone or Gmail settings inside Profile.
- Remove obsolete modal selectors, actions and legacy Google handoff flags after checking callers. Let account actions, checkout submit and order tracking start deliberate sign-in. Keep the prompt within its initiating flow.
- Use the canonical host and common session. Bind OAuth state to the browser, safe return path and saved checkout intent. Verify session before restoring account context and preserve checkout progress after Back or refresh. Keep Profile and order data protected while the tracking entry page stays public. [Checkout and sign-in plan](ratnavya-checkout-auth-plan.md)

Touch points include `web/src/components/comman/DesktopNav.tsx`, `Header.tsx`, `MobileNav.tsx`, `StorefrontModals.tsx`, `web/src/components/product/product-reviews.tsx`, `web/src/redux/features/uiSlice.ts`, the Google callback and `web/src/app/(pages)/product-details/[slug]/ProductDetail.tsx`.

## 8. Production configuration, backup and CDN migration

### Confirmed production facts

- `ratnavya.in` serves the storefront. Both the direct `api.ratnavya.in` route and the storefront’s `/api` rewrite answered the guest capability request.
- Local `web/.env`, `admin-panel/.env` and `api/.env` use localhost for application traffic. Local image settings point to the public development R2 host. The examples and both Next.js configurations also contain legacy CDN defaults. Production build settings are managed separately from these local files.
- The production inventory found 15 active catalog products and 22 product documents including deleted records. The scanned fields had 117 legacy R2 URL occurrences, including 78 on product records, 20 on category and subcategory records, 12 in order item snapshots, four in nested home page content and three across logo, banner and avatar fields. This count is a starting inventory. The migration dry run must enumerate whitelisted fields and deduplicate object keys.
- Two sampled R2 objects returned HTTP 200 and matching ETags from the custom domain on 29 November. A full GET for one active product returned `MISS` then `HIT` on repeat. The deployed storefront still returns HTTP 400 for that CDN image through `/_next/image`. The current local code bypasses the optimizer for already optimized R2 uploads. Verify direct image loading in both deployed apps before changing stored URLs. [Cloudflare R2 custom domain caching](https://developers.cloudflare.com/r2/buckets/public-buckets/)

### Backup and recovery checkpoint

The production MongoDB backup was created at `backups/mongodb/production-2026-11-29T11-13-32-422Z-xs8xqa.archive.gz`. It is 26,461 bytes, passed the gzip integrity check and is ignored by Git. SHA-256 is `e9b50a38d69cc728529da116a9298093e622b49ee63b15a7a48b3b1278b57226`. A restore drill is still a release requirement.

1. Use `pnpm backup:db --production` again immediately before the applied migration. Keep the archive and its checksum in restricted storage. Use the separately configured production connection and confirm the database name without showing credentials.
2. Restore into an isolated database on a compatible MongoDB and Database Tools version. Verify collection counts, sample product/gallery and order records, and comparable indexes. A gzip check confirms the archive can be read. The restore drill confirms it can be used for recovery. Use a maintenance window or the platform’s consistent snapshot facility if concurrent production writes make a consistent backup necessary. [MongoDB Database Tools guidance](https://www.mongodb.com/docs/database-tools/mongodump/mongodump-behavior/)
3. Capture a field-level rollback manifest for the CDN rewrite. Use it to reverse URL changes without losing orders or catalog edits made after the DB backup. Include the R2 object inventory separately, since MongoDB stores references to those objects.

### Environment and code fallbacks

| Scope | Production setting or change |
| --- | --- |
| Storefront build and runtime | `NEXT_PUBLIC_SITE_URL=https://ratnavya.in`, `NEXT_PUBLIC_API_URL=https://api.ratnavya.in` and `NEXT_PUBLIC_CDN_HOST=cdn.ratnavya.in`. Use one validated URL helper for the Next rewrite and server fetch. |
| API runtime | `APP_URL=https://ratnavya.in`, `FRONTEND_URL=https://ratnavya.in`, `CLOUDFLARE_PUBLIC_URL=https://cdn.ratnavya.in` and `CDN_HOST=cdn.ratnavya.in` where the hostname is needed. Validate pickup PIN and settings, OTP readiness, credentials and asset base independently. |
| Admin build and runtime | `NEXT_PUBLIC_BACKEND_URL=https://api.ratnavya.in`, `NEXT_PUBLIC_FRONTEND_URL=https://ratnavya.in` and `NEXT_PUBLIC_CDN_HOST=cdn.ratnavya.in`. Confirm the actual admin origin for redirects and allowlists. Normalize its rewrites and browser calls to the same config. |
| Browser requests | Keep storefront and admin browser calls on their own `/api` rewrite for cookies. Use the API host for upstream requests and payment webhooks. Verify redirects, credentials and host-only cookies on the published storefront. Allow exact origins in CORS only where direct client requests are needed. |
| Image serving | The current working tree uses direct image loading through `images.unoptimized` and permits the CDN in storefront image CSP. Verify both public hosts load through both apps. Check thumbnail sizing and bytes now that per-width Next transforms are disabled. Keep the legacy origins through migration and remove them after active consumers and caches have moved. |
| Secrets and deployment | Keep the database, Razorpay, Meta WhatsApp Cloud API, OAuth, Shiprocket ETA, Cloudflare write and cache invalidation credentials server-side. Replace the client-visible `NEXT_PUBLIC_REVALIDATE_SECRET` pattern with an authenticated server call and rotate its old value if it was published. Rebuild frontend apps after public build-time settings change. |
| Development and staging | Update all three `.env.example` files, actual local environment files by purpose, staging and production hosting settings, and code defaults. Keep local ports and isolated databases in development and staging. Explicitly opt into the production API or CDN for read-only checks, and validate a production build’s required upstream settings. |

Audit `web/next.config.ts`, `web/src/lib/server-fetch.ts`, `web/src/lib/utils.ts`, admin `next.config.ts`, `lib/api.ts`, `lib/invalidate-cache.ts`, and API `config/env.ts`, `config/cloudflare.config.ts` and `lib/cloudflare.ts`. Include image generation and upload paths, catalog import scripts, email links, SEO canonical and Open Graph images, and any links stored in homepage content. The S3-compatible R2 write endpoint remains the upload endpoint. The public CDN is for browser reads.

### URL migration runbook

1. Verify the Cloudflare custom domain maps to the correct R2 bucket. Check TLS, sample MIME type and matching ETag. Use GET to confirm `MISS` then `HIT` on repeat for representative assets. Check rendered image requests and responsive image sizes in both apps. Restrict long cache lifetimes to public, versioned assets. Use shorter caching or targeted purge for mutable filenames.
2. Deploy the direct image support to staging. Validate catalog, search, navigation, PDP, checkout, emails, order history and admin previews and uploads with both hosts. Promote this compatibility change and confirm the live image requests complete through both approved origins.
3. Add an idempotent dry-run migration with a narrow collection and field list. Include product `image`, `images[]` and `giftImages[]`, category image fields, banners, logo, approved nested page media and intentionally selected public R2 avatars and order image references. Verify homepage sections and media separately. Keep third-party URLs, relative paths, signed URLs and private or unrelated objects outside the rewrite.
4. For each exact approved legacy host, extract the object key without changing encoding, case, path or gallery order. Handle old storage-endpoint bucket prefixes explicitly. Verify the target exists and matches the source by ETag, size or checksum and MIME type. Quarantine broken source objects, missing targets and ambiguous cases. The dry run prints counts by collection, affected fields, skipped items and mismatches and writes an ignored reviewed manifest.
5. After the fresh backup and live image compatibility check, switch new public uploads to the CDN. Store the object key with future uploads so deletion can be done by key. Update old and new host parsing for media replacement and deletion during overlap. Leave the R2 object keys and bytes in place.
6. Apply the reviewed manifest in bounded batches. Condition every write on the old field value or document version so parallel edits survive. Preserve each product’s cover/gallery order and save applied row counts and mismatches. Test a small product batch and verify its images on the live storefront and admin before applying the rest.
7. Read back affected records and verify the CDN URL for every migrated object. Revalidate storefront catalog caches and metadata. Check representative full pages and warmed CDN headers. Keep the old hostname during overlap for browser caches, shared links, old emails and rollback.
8. To roll back, restore applied fields from the manifest only where they still match the migrated value, switch new upload URL settings back if needed and revalidate affected tags. Use the full DB archive for disaster recovery through the restore runbook. Turn off legacy public access only after checking every retained consumer and its cache lifetime.

## 9. Consolidate business rules

Put the purchase rules in one typed server policy module, for example `api/src/config/commercePolicy.ts`, with validated environment and store-setting overrides. Expose public display values through a small API response or quote. Keep provider credentials, eligibility internals and payment checks inside the API.

| Rule | Authoritative source |
| --- | --- |
| Product limits and stock | Quantity module owns aggregation and cap 10. Cart, quote, Buy Now, upload of variant packs and order edits use its result. |
| Prices and money | Quote module owns item price, promo allocation, gift wrap, customer delivery fee, payment mode, ₹50 COD advance and INR/paise rounding. Web, APIs, admin, receipts and emails render returned amounts. |
| Delivery | ETA module owns pickup selection, parcel fallback and 500 g minimum, preferred carriers, cache expiry and dispatch interpretation. Fulfillment stores actual package and courier details. |
| Verification | One account auth module owns WhatsApp consent and OTP expiry, retries, throttling, verified phone identity and session issuance. The order access module owns legacy guest token lifetime and account-order authorization. |
| Promotion policy | Promotion module owns date windows, scope checks, rounding inputs, reservation lifetime, cap accounting and refund reuse decisions. |
| Auth and environment | Server session owns auth truth. URL helpers own canonical origins, same-origin rewrites and approved public asset host mappings. |

Inventory numeric rules in `env.ts`, `Checkout.tsx`, `OrederSummery.tsx`, cart controls, payment retries and emails. Replace both the frontend hard-coded ₹50 shipping placeholder and duplicated automatic discount thresholds. Keep gift wrap, COD advance, actual fulfillment cost, low stock display and checkout quantity cap as distinct named rules. Keep provider protocol limits with that provider’s configuration and layout sizes with the design system.

Use return shapes and error codes as the interface between web, admin and API. Centralize one order presenter for confirmation, tracking, email and admin, with a legacy read adapter for older orders. Share catalog and cart normalization across cart operations, quote and submit. Keep Meta WhatsApp, Razorpay, Shiprocket ETA and R2 behind small adapters that can be replaced by fixtures for staging checks. Move provider calls to the stage that actually needs them.

## 10. Implementation and rollout order

| Phase | Work | Exit condition |
| --- | --- | --- |
| 0. Clear current blockers | Resolve the storefront type error and prevent recipient-phone-only history access. Confirm free delivery, per-product limit, no-email fulfillment and low-total COD and refund policy. Record running revisions. | Storefront type check passes and order ownership is enforced. The policy choices and backup/restore steps are settled. |
| 1. Config compatibility and storefront fixes | Finish dual-host direct image support, normalize admin API redirects, validate asset URL generation and finish local layout and auth prompt changes. | Staging and live apps load images from both approved hosts. Navigation and product changes pass viewport and accessibility checks. |
| 2. Auth and checkout foundations | Add Meta WhatsApp and Google intent sign-in, the shared customer session, safe tracking, Gmail linking and account-authenticated checkout resume. Wire the quote foundation into submit and enforce the cart cap. | A signed-out shopper can sign in and resume one accepted checkout. Tracking signs in and reveals only authorized orders. Legacy orders and their payments still reconcile. |
| 3. Payments and ETA | Add ETA carrier selection, remove carrier pricing/card, charge the fixed COD advance, remove online discounts and put the normal buttons into review. Unify settlement, retries and refunds. | Both payment methods pass Razorpay Test Mode, including duplicate, late and out-of-order events. ETA follows preference and fallback cases. |
| 4. Promotions and fulfillment | Add promotion admin and redemption, customer offer discovery and manual shipment recording. Complete receipts, order status and stock integrations. | Admin can create scoped and limited rules. End-to-end manual shipment proves exact COD collection and prepaid collection amounts. |
| 5. Migration and promotion | Run backup and restore drill. Verify scoped assets and complete the reviewed CDN manifest. Verify a real Meta WhatsApp code with an authorized staging recipient and run mobile account and checkout tests. Switch storefront and API together to require sign-in for new orders before exposing the checkout. | CDN rewrite reconciles. New checkout meets every release check and staff can operate the manual order process. |
| 6. Retire old paths | Drain legacy payments and shipment jobs. Remove the old guest creation, legacy OTP/file delivery and automated Shiprocket mutation code after confirming the new paths are stable. Monitor payment, WhatsApp and checkout outcomes. | Historical orders remain accessible through authorized paths and remaining payments reconcile. |

Use a checkout version or release switch that changes both sides together. Deploy additive API changes before the matching storefront. Pending orders keep their original payment amounts, promotion rules and shipment history. Keep a documented rollback switch for new checkout submissions and a separate URL manifest rollback. Roll back new traffic if payment amounts, order creation, stock, promo caps, shipping quotes or account privacy diverge. Keep webhook reconciliation available during rollback so captured money is still matched to orders.

## 11. QA and release evidence

| Area | Minimum staging coverage |
| --- | --- |
| Sign-in and resume | Try cart and Buy Now signed out. Test WhatsApp consent, correct, wrong, expired and replayed codes, resend, missing configuration and timeout. Test Google callback, cancellation and account selection. Check one order and same approved amounts after sign-in, refresh and retry. Use an authorized real Meta WhatsApp delivery in staging. |
| Tracking and Gmail linking | Verify no send on consent decline, successful code signs the user in, history persists after refresh, and another account’s order remains hidden even with a matching shipping phone. Verify the toast, Profile reminder, optional Gmail linking and identity conflicts. |
| Address and checkout UI | Test successful PIN lookup, manual entry, blank optional email, unsupported PIN and temporary ETA failure. Preserve contact, address and promo after refresh or payment return. Check layout at 320, 360, 390 and 430 px and at 200% zoom. Confirm labels, focus, keyboard, touch buttons and inline feedback. |
| ETA and manual shipment | Preferred one, both preferred, neither preferred, preferred result without an ETA, invalid/stale timestamps, no serviceable courier and provider timeout. Check IST date display. Staff manually record a prepaid and COD shipment and confirm the real remaining COD balance. |
| Money and payment | Compare server quote, Razorpay amount, confirmed order, receipt and admin values. Test prepaid, COD ₹50, total at/below ₹50, promo applied/removed, declined payment, cancellation, timeout, retry, parallel submit and duplicated or out-of-order signed callbacks. Check one charge/advance, one order and one stock decrement. |
| Refund and COD settlement | Verify advance-only refund, online refund, partial product refund with promo allocation, post-delivery cash return if offered, manual cash collection, remittance and cancellation/RTO. Check audit records and forbid a second refund or collection. |
| Promos | Public/site-wide, product-only, shopper-only, shopper plus product, fixed and percentage, expired and paused, min subtotal, max discount, different display settings, one use per identity and global caps. Run concurrent attempts for the last available use. Check private code discovery only after ownership proof. |
| Cart limit | Test 9/10/11, two color lines and packs that combine past 10, missing stock, concurrent adds, stale/persisted cart, signed-in merge, direct item and forged oversized submission. Confirm legitimate reductions and corrections work. |
| Navigation and PDP | All mega-menu panels and hover/keyboard transitions with Windows-style scrollbar space and normal overlay scrollbars. One product heading after the gallery on mobile. Check the product buy box and bottom navigation where the 390 px view extended 4 px past the viewport. Keep storefront browsing free of global auth popups and verify intentional sign-in returns to the original flow. |
| Environments and CDN | Verify storefront and API revision, HTTPS, cookies, exact registered Google redirect, error logs and cache headers. Test migrated and legacy URLs in both Next.js apps, cold and warm image requests and dry-run/apply/rollback consistency. Check checkout, guest confirmation and promo responses are private. |

Record Git SHA, environment, device or browser, test date, owner, result and redacted evidence for each case. Keep the new checkout behind the release decision until Meta WhatsApp delivery and sign-in, safe tracking, both payment paths, manual COD collection, URL migration and restore validation pass in staging. Check production browse, pricing and image smoke tests after promotion. Any paid production smoke order should use the established authorized low-value reconciliation procedure.

## Implementation checkpoint — 1 December 2026

- The working branch contains account sign-in through Meta WhatsApp Cloud API and Google, checkout intent resume, server quotes, promotion rules and admin editing, ₹50 COD advance, preferred-carrier ETA, manual fulfillment records and account-scoped tracking. New payment settlement handles duplicate captures and stock changes in a database transaction. New-order cancellation restores only settled stock and requests a refund for the amount actually paid.
- Product colour galleries and the retired-field cleanup are implemented separately in [the catalogue plan](ratnavya-product-variant-plan.md). Local MongoDB fixtures passed for gallery cover/fallback, the ten-unit cap, unpaid cancellation, COD advance refund amount and repeat cancellation. Type checks and production builds passed locally. These checks do not prove a complete live purchase.
- Staging evidence remains open for authorized Meta message delivery, Google return/session persistence, quote and payment success/failure with signed callbacks, promotion concurrency, manual shipment and COD collection, real R2 upload timing, mobile devices, accessibility, SEO and performance. The existing production backup needs a fresh archive and restore drill before any production catalogue or CDN migration.
- Keep the release branch separate from `main`. Do not promote the checkout or run production field purges until the P0 launch gates and the above integration checks are recorded with owners and evidence.
- Automatic checkout refunds send a stable `X-Refund-Idempotency` key and refund receipt based on the order ID. If the provider request fails or its result is uncertain, staff must reconcile the payment and refund in Razorpay before retrying. [Razorpay refund idempotency documentation](https://hdfcbank-collectnow-docs.razorpay.com/api/refunds/normal-refunds-idempotent/).
