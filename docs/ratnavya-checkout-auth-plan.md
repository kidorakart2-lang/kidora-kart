# Ratnavya checkout and sign-in plan

## Findings from 29 November 2026

- The public checkout page returns HTTP 200. Its JavaScript still opens a login modal when a guest attempts payment. The public API is reachable, but an anonymous guest order route probe returned the API's generic “Route not found” response. Both observations match behavior before the guest checkout work in commit `2bb5396`. The exact deployed revisions and environment settings are still to be confirmed.
- The current source opens checkout to guests and supplies public guest order and payment routes. The earlier guest checkout, address and Razorpay checks ran against an isolated staging setup. [Staging QA record](ratnavya-staging-qa.md)
- The Google sign-in button skips saving the return path on `/login`, and the callback falls back to `/profile`. The login modal's link to the login page also drops the original query string. [Google button](../web/src/components/comman/GoogleLoginBtn.tsx) · [Callback](../web/src/app/(pages)/auth/google/callback/page.tsx) · [Login modal](../web/src/components/comman/LoginModal.tsx)
- The existing session code combines persisted Redux state, a JavaScript-readable access cookie, and an HttpOnly cookie checked by the route proxy. Profile, cart and wishlist reads can clear auth state on a 401. Order requests can also clear it when refresh hits a network error. Customer access tokens last seven days and refresh tokens last five days. [Profile query](../web/src/lib/useProfile.ts) · [Order client](../web/src/lib/orderService.ts) · [Cookie options](../api/src/lib/tokens.ts)

## 1. Restore guest checkout with 2Factor.in

The guest checkout link and Buy Now both use the public checkout page. Keep the guest cart, address, PIN lookup, and server-side delivery quote through the phone verification and payment steps. Use 2Factor.in SMS to confirm the shipping phone and keep Google sign-in optional.

- The implementation sends a code after the customer requests one and checks it with the 2Factor.in session kept on the server. It applies a five-minute code lifetime, a one-minute resend delay, five sends per phone per hour, five checks per code, and per-IP limits. The verified proof expires after 30 minutes and is scoped to the phone and checkout attempt. The order API validates it before creating a guest order and records the verification time. [2Factor.in phone verification guide](https://dial2verify.com/corp/support-system/tkt/knowledgebase.php?article=19)
- When `TWO_FACTOR_API_KEY` is absent, checkout proceeds with an unverified phone. When the key is set and the provider fails, the shopper can retry from the shipping form. Keep the checkout draft during either path. A guest order uses its existing order-scoped token for payment and confirmation.
- Deploy the matching web and API builds together on staging. Confirm that `GET /api/website/orders/guest/phone-verification` returns the expected `required` flag and verify the new MongoDB indexes. Configure the staging SMS key, use the approved template if applicable, and verify receipt on a real Indian mobile number. Confirm both prepaid and the existing COD advance option in Razorpay Test Mode.

## 2. Return Google users to the same page

1. Capture the full storefront path and query at the sign-in entry point. From the login page, read and validate `returnTo`. Preserve `/checkout?type=cart` and `/checkout?type=direct`, product filters, and other relevant query parameters.
2. Store the destination with an expiring, single-use OAuth state tied to the browser that started the request. Accept only relative destinations on the storefront. Use the canonical storefront callback for both Google authorization and code exchange. Handle cancellation by returning to the original page with the draft intact. [Google OAuth documentation](https://developers.google.com/identity/protocols/oauth2/web-server)
3. On success, confirm that the storefront session is usable, sync the guest cart and wishlist, and replace the callback page with the saved destination. Use the home page if sign-in began without a return destination. Preserve manual shipping edits and the Buy Now item. Confirm cart sync before clearing local cart items.

## 3. Restore and renew the storefront session

1. Keep browser auth calls on the storefront host through the `/api` rewrite. Confirm the callback response sets the expected cookies for the storefront and that a following request to `/api/website/user/profile` succeeds from checkout.
2. Give the storefront one session check. Let header, checkout and protected pages distinguish a session check in progress, a signed-in customer, a guest, and a temporary API failure. Treat persisted client state as UI data and use the server session as the source of truth.
3. Coordinate refresh in one path, allow the refresh cookie to outlive the access token, and retry a failed authenticated request once after renewal. Keep the draft and session UI during temporary failures. Clear the session after confirmed invalidation or logout. Use the existing order attempt when retrying payment to preserve order and charge idempotency.
4. Verify session restoration on refresh, browser Back, return from Google, a new tab, and after access-token expiry. Test cookie handling and payment return on iOS Safari and Android Chrome.

## 4. Verify deployed environment settings

| Setting | What to verify |
| --- | --- |
| Web `NEXT_PUBLIC_API_URL` | Points at the matching deployed API root. The rewrite now accepts the base URL with or without a final slash. Rebuild the web deployment after changing it. |
| API `FRONTEND_URL` | Use `https://ratnavya.in` as the production storefront origin. Google must have the exact `https://ratnavya.in/auth/google/callback` redirect registered. Use the corresponding origin and Google client in staging. |
| API `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` | Use the credentials for the matching redirect registration. Keep the secret on the API. |
| API `JWT_SECRET`, `NEW_DB_URL` and `NODE_ENV` | Use the same session signing secret and database across replicas in each environment. Use `NODE_ENV=production` and HTTPS for production cookies. |
| API `CORS_ORIGINS` | Check the exact allowed origins if clients intentionally call the API host directly. Storefront auth should use the same-origin rewrite. |
| API `TWO_FACTOR_API_KEY` and `TWO_FACTOR_OTP_TEMPLATE` | Set the API key on the API host. The template name is optional and must match the approved name if used. Check provider readiness and delivery before enabling SMS in production. [2Factor.in custom template guide](https://dial2verify.com/corp/support-system/tkt/knowledgebase.php?article=21) |

To isolate session loss, follow one Google login from the callback through checkout. If the callback carries cookies and `/profile` returns a user while the UI appears signed out, investigate frontend session restoration. If cookies are absent on the request, check the origin, cookie attributes and rewrite. If they arrive and the API responds 401, check token expiry, refresh, and the database and signing configuration on the active API.

## 5. Release checks

| Flow | Pass condition |
| --- | --- |
| Guest cart and Buy Now | An incognito mobile user can edit and retain the address, confirm PIN serviceability, verify the phone, pay and open the order confirmation. |
| SMS verification | A real SMS arrives. Wrong, expired, replayed and rate-limited codes are handled. Changing the shipping number requires a matching proof. An unset key permits an unverified guest order and a configured provider outage keeps the address and offers a retry. |
| Session after Google | Sign-in from checkout, a product page, and the dedicated login page returns to the exact intended page. Checkout recognizes the user after Back, refresh and token renewal. |
| Payment and access | Repeating the checkout request yields the same order. Webhook retries preserve one stock change and one payment. Guest order access requires the scoped token and account order history requires ownership. |
| Production routing | The deployed storefront and API use the intended revisions. The public guest capability route answers through the canonical storefront host. Confirm the launch gates before promoting either deployment. |

## Checks completed in this workspace

- API and storefront type checks passed.
- The API checks used isolated MongoDB databases and mocked provider responses. They covered missing configuration, provider failure, concurrent resends, wrong and expired codes, replay, phone and attempt binding, guest order creation and idempotent retries.
- Mobile Chromium at 390 px exercised the shipping form, retry after send failure, code entry, refresh, a changed phone and the payment handoff. The browser test used fixture responses for the API and Razorpay.
- Real 2Factor.in delivery, Google return and session renewal, and the deployed checkout remain release checks.
