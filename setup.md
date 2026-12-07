# Integration Setup — Razorpay, Resend & WhatsApp OTP

Everything needed to take payments, mail and WhatsApp sign-in working end to
end on Ratnavya: keys, dashboard configuration, webhook endpoints, signature
verification, local testing, and troubleshooting.

The Razorpay and Resend webhooks are receiver endpoints only — the storefront and
admin panel never call them. If the API has no public HTTPS URL, the providers
cannot deliver events and payments/email status will drift. WhatsApp also has a
webhook receiver; see 3.5.

## Brand inboxes

| Inbox | Purpose | Used as |
| --- | --- | --- |
| `order@ratnavya.in` | Transactional sending identity (order receipts, OTPs, refunds) | `RESEND_FROM_EMAIL` |
| `help@ratnavya.in` | Human support inbox customers write to | `SUPPORT_EMAIL`, reply-to, footer of every email |

`order@ratnavya.in` is a **sending** identity: Resend sends as it and does not
receive mail. `help@ratnavya.in` is a real mailbox (Google Workspace, Zoho, or
Cloudflare Email Routing) and is where replies land — every email sets
`Reply-To: help@ratnavya.in` from `SUPPORT_EMAIL`, except contact-form
notifications, which reply to the customer who wrote in.

---

# 1. Razorpay

## 1.1 API keys

Razorpay Dashboard → **Account & Settings → API Keys → Generate Key**.

- Test mode keys start with `rzp_test_`, live keys with `rzp_live_`.
- The key **secret is shown once** — store it immediately.
- Test and live keys are separate; a test key silently fails against live cards.

```env
RAZORPAY_KEY_ID=rzp_live_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Never put either value in `NEXT_PUBLIC_*` variables or the storefront bundle.

## 1.2 Webhook endpoint

Razorpay Dashboard → **Account & Settings → Webhooks → Add New Webhook**.

| Field | Value |
| --- | --- |
| Webhook URL | `https://api.ratnavya.in/api/website/orders/webhooks/razorpay` |
| Secret | a long random string you generate and paste into `RAZORPAY_WEBHOOK_SECRET` |
| Active Events | `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed` |
| Alert email | `help@ratnavya.in` (so failed deliveries reach support) |

Generate the secret with:

```bash
openssl rand -hex 32
```

```env
RAZORPAY_WEBHOOK_SECRET=<the same string you pasted into Razorpay>
```

Local development uses a tunnel; the URL must be reachable without auth:

```bash
ngrok http 5000
# then use https://<ngrok-subdomain>.ngrok-free.app/api/website/orders/webhooks/razorpay
```

## 1.3 How the signature is verified

`api/src/controller/web/order.controller.ts` → `handleWebhook`
(`api/src/routes/web/order.routes.ts`, mounted at `/api/website/orders`).

- Header: `X-Razorpay-Signature`, lowercase hex HMAC-SHA256 of the **raw** body.
- Key: `RAZORPAY_WEBHOOK_SECRET`.
- Comparison is hex-validated and constant-time (`crypto.timingSafeEqual`).
- The raw body matters. `api/src/server.ts` routes this exact path through
  `raw({ type: "application/json" })` instead of `express.json()`; re-parsing
  JSON would change the bytes and break every signature.

Failure responses:

| Response | Meaning |
| --- | --- |
| `500 {"error":"Webhook secret not configured"}` | `RAZORPAY_WEBHOOK_SECRET` is missing on the server |
| `400 {"error":"Missing signature"}` | Request is not from Razorpay (or a proxy stripped the header) |
| `400 {"error":"Invalid signature"}` | Secret mismatch, or the body was modified in transit |
| `429` | More than 100 webhook requests per minute from one IP |
| `200 {"status":"ok"}` | Accepted — including events the app does not act on |

## 1.4 What each event does

| Event | Effect |
| --- | --- |
| `payment.captured` | Confirms the order, records the payment, queues the order-confirmed email |
| `payment.failed` | Marks the order `payment_failed` so the storefront can offer "Retry Purchase" |
| `order.paid` | Logged only — `payment.captured` already confirms the order |
| `refund.created` | Records the refund as initiated |
| `refund.processed` | Marks the refund complete and sends the refund email |
| `refund.failed` | Records the failure for admin follow-up |
| anything else | Logged as `Unhandled webhook event`, returns `200` so Razorpay stops retrying |

The webhook is the safety net, not the only path: the checkout callback verifies
the payment on return, and **Admin → Orders → Sync Stuck Payments** re-checks
each pending order directly against Razorpay for anything both missed.

## 1.5 Verify it works

1. `curl https://api.ratnavya.in/` returns `server started` (the API is public).
2. Razorpay Dashboard → Webhooks → your endpoint → **Test** on `payment.captured`.
   A `200` means the secret and URL are correct; a `400` means the secret differs.
3. Place a test order in test mode with card `4111 1111 1111 1111`, any future
   expiry and CVV.
4. The order moves to `confirmed` and the receipt email appears in
   **Admin → Emails**.

---

# 2. Resend

Resend sends every transactional email — order receipts, password-reset OTPs,
delivery OTPs, refunds, review notices and anything an admin composes. Gmail
SMTP is only a fallback when Resend fails.

## 2.1 Account and API key

1. Create an account at [resend.com](https://resend.com) using `help@ratnavya.in`.
2. **API Keys → Create API Key** → permission **Sending access** → domain
   `ratnavya.in`.
3. Copy the key (starts with `re_`); it is shown once.

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxx
```

## 2.2 Verify the sending domain

**Domains → Add Domain → `ratnavya.in`.** Resend then shows the DNS records to
create — the hostnames and values it displays are authoritative; do not copy
them from another project.

| Record type | Purpose |
| --- | --- |
| `MX` on the sending subdomain | Receives bounce feedback |
| `TXT` (SPF) on the sending subdomain | Authorises Resend to send for the domain |
| `TXT` / `CNAME` (DKIM) | Cryptographically signs outgoing mail |

Add them at your DNS host, then press **Verify**. Verification usually takes
minutes and up to 72 hours after a nameserver change. Until the domain shows
**Verified**, only `onboarding@resend.dev` can be used as the sender, and it can
only deliver to the Resend account owner's address.

```env
# Until ratnavya.in is verified:
RESEND_FROM_EMAIL=onboarding@resend.dev

# After verification — production value:
RESEND_FROM_EMAIL=order@ratnavya.in
```

The sender name comes from `APP_NAME`, so recipients see
`Ratnavya <order@ratnavya.in>`. Do not use `help@ratnavya.in` as the sender:
manual replies would arrive in an outbox nobody reads.

## 2.3 Webhook endpoint

Resend Dashboard → **Webhooks → Add Webhook**.

| Field | Value |
| --- | --- |
| Endpoint URL | `https://api.ratnavya.in/api/website/email/webhook/resend` |
| Events | `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`, `email.opened`, `email.clicked` |

After saving, open the endpoint and copy its **Signing Secret** — it starts with
`whsec_`.

```env
RESEND_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Restart the API after adding it. With no secret set the endpoint rejects
everything with `500 {"error":"Resend webhook secret not configured"}`.

## 2.4 How the signature is verified

`api/src/controller/web/emailWebhook.controller.ts` → `handleResendWebhook`
(mounted at `/api/website/email`).

Resend signs with **Svix**:

1. Base64-decode the secret after stripping the `whsec_` prefix — those bytes are
   the HMAC key.
2. Build `signedContent = svix-id + "." + svix-timestamp + "." + rawBody`.
3. Signature is `base64(HMAC-SHA256(key, signedContent))`.
4. Compare against every `v1,<signature>` entry in `svix-signature`
   (space-separated, several during secret rotation) in constant time.
5. Reject if `svix-timestamp` is more than **5 minutes** from server time, which
   blocks replays.

The raw body is preserved by the same `server.ts` path list that serves the
Razorpay webhook, then re-read at route level with `raw({ type: "application/json" })`.

| Response | Meaning |
| --- | --- |
| `200 {"received":true}` | Accepted (also returned when no log row matches) |
| `400 {"error":"Invalid signature"}` | Wrong secret, tampered body, or timestamp outside the 5-minute window |
| `400 {"error":"Payload is missing data.email_id"}` | Not a Resend email event |
| `429` | More than 100 webhook requests per minute from one IP |
| `500` | Secret not configured, or processing failed |

## 2.5 What each event does

Every outbound email is stored in the `email_logs` collection with the provider's
message id (`providerId`). The webhook matches on that id and updates the row.

| Event | Effect on the log |
| --- | --- |
| `email.sent` | delivery status `sent` |
| `email.delivered` | delivery status `delivered` + `deliveredAt` |
| `email.delivery_delayed` | delivery status `delayed` |
| `email.bounced` | delivery status `bounced`, **status `failed`**, bounce message stored as the error so it can be resent |
| `email.complained` | delivery status `complained`, status `failed` (recipient marked it as spam) |
| `email.failed` | delivery status `failed`, status `failed`, reason stored |
| `email.opened` / `email.clicked` | recorded as `lastEvent` only — engagement does not change delivery state |

Anything that ends up `failed` is listed under **Admin → Emails → Failed** with a
**Resend** button. Resend only retries its own HTTP calls, so an address that
bounced stays failed until an admin fixes the address or resends.

## 2.6 Verify it works

1. Send a test email from **Admin → Emails → Compose** to your own address.
2. It appears immediately with status `sent`; after a few seconds the Resend
   webhook flips the delivery state to `delivered`.
3. Resend Dashboard → Webhooks → your endpoint → **Send test event** for
   `email.delivered` to exercise the receiver without sending mail.
4. To test the signature locally, with the API on `localhost:5000`:

```bash
export RESEND_WEBHOOK_SECRET='whsec_...'          # same value as the API's .env
BODY='{"type":"email.delivered","data":{"email_id":"<providerId of a log row>"}}'
ID="msg_$(date +%s)"; TS=$(date +%s)
KEYHEX=$(printf '%s' "${RESEND_WEBHOOK_SECRET#whsec_}" | base64 -d | xxd -p -c 256)
SIG=$(printf '%s.%s.%s' "$ID" "$TS" "$BODY" \
  | openssl dgst -sha256 -mac HMAC -macopt hexkey:"$KEYHEX" -binary | base64)

curl -i -X POST http://localhost:5000/api/website/email/webhook/resend \
  -H 'content-type: application/json' \
  -H "svix-id: $ID" -H "svix-timestamp: $TS" -H "svix-signature: v1,$SIG" \
  --data-binary "$BODY"
```

Flip one character of the signature to confirm the endpoint answers `400`.

A tunnel is required for Resend to reach a development machine:

```bash
ngrok http 5000
# point the Resend endpoint at https://<subdomain>.ngrok-free.app/api/website/email/webhook/resend
```

## 2.7 Fallback sender

If Resend is unreachable or returns an error, the API retries over Gmail SMTP.
This is a backup path, not a replacement — Gmail throttles hard and rewrites the
sender as the Gmail address.

```env
MY_GMAIL=your-email@gmail.com
MY_GMAIL_PASSWORD=xxxx-xxxx-xxxx-xxxx   # 16-character Google app password
```

Requires 2-Step Verification. The contact form only notifies `MY_GMAIL`, so an
install with Resend configured but no Gmail credentials drops contact-form mail.

---

# 3. Meta WhatsApp (OTP sign-in)

The API sends one-time codes over the WhatsApp Cloud API. Shoppers enter a
mobile number, receive a six-digit code in WhatsApp, and get a signed-in session
back. There is no SMS fallback; Google sign-in is the alternative.

## 3.1 Endpoints

Mounted at `/api/website/user`.

| Endpoint | Body | Result |
| --- | --- | --- |
| `GET /phone-auth/config` | — | `{"available": true}` when the env shape is complete |
| `POST /phone-auth/start` | `{ phone, purpose, consent: true }` | `200` with `challengeId`, `resendAt`, `expiresAt` |
| `POST /phone-auth/verify` | `{ phone, purpose, challengeId, code }` | signs the shopper in (or links the number) and sets session cookies |

`purpose` is one of `login`, `checkout`, `tracking`, `link`. `link` requires an
already signed-in shopper; the other three reject one.

`/start` sets an httpOnly `ratnavyaAuthBrowser` cookie and the challenge is bound
to it. `/verify` must come from the same browser or it answers `400 Request a new
WhatsApp code from this browser.` Requests with a cross-site `Origin` are
rejected with `403`.

Limits: code valid **5 minutes**, resend cooldown **60 seconds**, **5 sends per
hour** per number, **5 wrong attempts** per code. Per-IP rate limits are 12 sends
and 30 verifies per 15 minutes.

## 3.2 Meta prerequisites

1. Create a **Business**-type app at [developers.facebook.com](https://developers.facebook.com)
   and add the **WhatsApp** product.
2. Connect a WhatsApp Business Account and add your sender phone number. A test
   number can only message recipients added under **API Setup → To → Manage
   phone number list**.
3. Create an **AUTHENTICATION** template (the copy-code variant, not a marketing
   template). The API sends exactly two components:
   - a body parameter holding the six-digit code (`{{1}}` in the body)
   - a URL button parameter at index `0` (`sub_type: "url"`), also the code

   Record its name and language. This repo defaults to the name `login_otp` and
   language `en_US`; if yours differ, set the env vars instead of editing code.
4. Generate a **permanent System User token** in Meta Business Suite → **System
   Users** → *Generate token* with `whatsapp_business_messaging` (and
   `whatsapp_business_management` for template reads). Do **not** copy the
   temporary token from API Setup — it can expire in 24 hours, and an expired
   token makes every send fail while `/phone-auth/config` still reports
   `available: true`.

```env
META_WHATSAPP_ACCESS_TOKEN=<permanent system-user token>
META_WHATSAPP_PHONE_NUMBER_ID=1471596066041216
META_WHATSAPP_OTP_TEMPLATE=login_otp
META_WHATSAPP_OTP_LANGUAGE=en_US
META_GRAPH_API_VERSION=v23.0
META_WHATSAPP_VERIFY_TOKEN=<random string, also entered in Meta>
META_WHATSAPP_APP_SECRET=<Meta app → Settings → Basic → App secret>
# Admin panel cost estimate only; Meta bills the app directly.
META_WHATSAPP_AUTH_COST_INR=0.115
```

`META_GRAPH_API_VERSION` must look like `v23.0` and the template name must match
`^[a-z][a-z0-9_]*$`; otherwise sign-in reports `temporarily unavailable`.
Restart the API after changing any of these — env is read once at boot.

## 3.3 Verify the credentials before blaming the app

`/phone-auth/config` only checks that the variables are present and well-formed.
It does not call Meta. To prove the token is live:

```bash
curl -s "https://graph.facebook.com/$META_GRAPH_API_VERSION/$META_WHATSAPP_PHONE_NUMBER_ID?fields=display_phone_number,verified_name,quality_rating" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN"
```

- `200` with the number's display name and quality rating: credentials are good.
- `401` / `code 190`: the token is invalid or expired. Error subcode `463` means
  it expired on a specific date — regenerate a permanent System User token.
- `400` / `code 100`: wrong phone number ID or wrong Graph version.

## 3.4 Test the flow

Keep a cookie jar; `/verify` needs the cookie set by `/start`.

```bash
B=http://localhost:5000/api/website/user/phone-auth
J=/tmp/wa-cookies.txt; rm -f $J

curl -s -c $J -b $J -X POST "$B/start" -H 'content-type: application/json' \
  -d '{"phone":"8387840848","purpose":"login","consent":true}'

curl -s -c $J -b $J -X POST "$B/verify" -H 'content-type: application/json' \
  -d '{"phone":"8387840848","purpose":"login","challengeId":"<from start>","code":"<from WhatsApp>"}'
```

| Response | Meaning |
| --- | --- |
| `200` from `/start` | Meta accepted the template message — the code is on its way |
| `503 We couldn't send the WhatsApp code` | Meta rejected the send: expired token, unapproved template, or a recipient not on the test-number allow list |
| `429 Please wait before requesting another code` | 60-second cooldown, or 5 sends used in the hour |
| `400 The WhatsApp code is incorrect or expired` | wrong code, already used, or older than 5 minutes |
| `200` from `/verify` | signed in; a user is created on first use and linked on `purpose: "link"` |

Sends cost money and reach a real phone. Use the test number and its allow-listed
recipients while validating.

## 3.5 Webhooks

The receiver lives at `/api/website/whatsapp/webhook` and is public — it is
called by Meta, never by the storefront. It answers both halves of Meta's
handshake:

- **`GET`** — callback-URL verification. Echoes `hub.challenge` as `text/plain`
  only when `hub.mode` is `subscribe` and `hub.verify_token` matches
  `META_WHATSAPP_VERIFY_TOKEN`. Anything else gets `403`; if the env var is
  unset it gets `503`.
- **`POST`** — event delivery. Requires `X-Hub-Signature-256`, an HMAC-SHA256 of
  the **raw** request body keyed with the Meta **app secret**
  (`META_WHATSAPP_APP_SECRET`). Missing or wrong signature gets `401` and the
  body is ignored. The route is registered in `RAW_BODY_PATHS` in
  `api/src/server.ts` for exactly this reason: a JSON round-trip would change
  the bytes and break the signature.

### Register the callback

1. Set `META_WHATSAPP_VERIFY_TOKEN` to a long random string and
   `META_WHATSAPP_APP_SECRET` to the **App secret** from Meta app → **Settings →
   Basic**. Restart the API.
2. Meta app → **WhatsApp → Configuration → Webhook → Edit**:
   - Callback URL: `https://<api-host>/api/website/whatsapp/webhook`
   - Verify token: the same string as `META_WHATSAPP_VERIFY_TOKEN`
3. Click **Verify and save** — Meta calls the `GET` endpoint and expects the
   challenge echoed back.
4. **Manage** the subscription and tick **messages**.

### What the events do

| Event | Handling |
| --- | --- |
| `statuses` → `sent` / `delivered` / `read` | Updates `deliveryStatus` on the OTP challenge that sent the message, plus `sentAt` / `deliveredAt` / `readAt` |
| `statuses` → `failed` | Stores `deliveryStatus: "failed"` and the Meta error reason in `deliveryError`; logged as a warning |
| inbound `messages` | Logged only — this app never replies |

Statuses are matched on the WhatsApp message id (`wamid...`) returned by the
send, which `/phone-auth/start` now stores on the challenge. A status for an
unknown message is logged and acknowledged with `200` so Meta stops retrying.

### Check it locally

```bash
# 1. Verification handshake (should print the challenge)
curl "http://localhost:5000/api/website/whatsapp/webhook?hub.mode=subscribe\
&hub.verify_token=$META_WHATSAPP_VERIFY_TOKEN&hub.challenge=1234567890"

# 2. A signed event (should return {"received":true})
BODY='{"object":"whatsapp_business_account","entry":[]}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$META_WHATSAPP_APP_SECRET" | awk '{print $2}')
curl -X POST http://localhost:5000/api/website/whatsapp/webhook \
  -H 'content-type: application/json' \
  -H "x-hub-signature-256: sha256=$SIG" \
  --data "$BODY"
```

To reach the endpoint from Meta during local development, expose the API with a
tunnel (ngrok or Cloudflare Tunnel) and use the HTTPS URL as the callback.

## 3.6 Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `available: false` or `503 ... continue with Google` | One of the five env vars is missing or malformed |
| `503` immediately after a config that says available | Expired token — check with the Graph call in 3.3 |
| `503` with a valid token | Template not approved, wrong name/language, or recipient not allow-listed on a test number |
| `400 Request a new WhatsApp code from this browser.` | `/verify` sent without the cookie, or from another browser |
| `403 Request origin was not accepted` | `Origin` does not match `FRONTEND_URL` / `APP_URL` |
| Meta says the callback URL could not be verified | `GET` returned `403` — verify token differs, or `hub.mode` was not passed |
| Webhook returns `503` on verification | `META_WHATSAPP_VERIFY_TOKEN` is unset; restart after setting it |
| Every event returns `401` | `META_WHATSAPP_APP_SECRET` is wrong or unset — it must be the app secret, not the access token |
| Webhook returns `500` | `META_WHATSAPP_APP_SECRET` unset, or event processing threw; check the API log |

---

# 4. Environment reference

| Variable | Required | Used by |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | yes | API — order creation |
| `RAZORPAY_KEY_SECRET` | yes | API — order creation, refunds |
| `RAZORPAY_WEBHOOK_SECRET` | yes | API — webhook signature check |
| `RESEND_API_KEY` | yes | API — primary email provider |
| `RESEND_FROM_EMAIL` | yes | API — sender address (`order@ratnavya.in` in production) |
| `RESEND_WEBHOOK_SECRET` | yes | API — Svix signature check for delivery events |
| `MY_GMAIL` / `MY_GMAIL_PASSWORD` | no | API — SMTP fallback, contact-form notifications |
| `APP_NAME` | yes | API — sender display name and email subjects |
| `SUPPORT_EMAIL` | yes | API — reply-to and email footer (`help@ratnavya.in`) |
| `APP_URL` / `FRONTEND_URL` | yes | API — links inside emails, CORS, WhatsApp request origin |
| `META_WHATSAPP_ACCESS_TOKEN` | for WhatsApp sign-in | API — permanent System User token |
| `META_WHATSAPP_PHONE_NUMBER_ID` | for WhatsApp sign-in | API — sender phone number ID |
| `META_WHATSAPP_OTP_TEMPLATE` | for WhatsApp sign-in | API — approved authentication template name |
| `META_WHATSAPP_OTP_LANGUAGE` | no | API — template language, defaults to `en_US` |
| `META_GRAPH_API_VERSION` | for WhatsApp sign-in | API — Graph version, e.g. `v23.0` |
| `META_WHATSAPP_VERIFY_TOKEN` | for WhatsApp webhooks | API — shared secret echoed during Meta's callback verification |
| `META_WHATSAPP_APP_SECRET` | for WhatsApp webhooks | API — Meta app secret used to validate `X-Hub-Signature-256` |
| `META_WHATSAPP_AUTH_COST_INR` | no | API — estimated ₹ per authentication message for the admin WhatsApp page (default `0.115`, Meta India rate) |

Checklist for a new environment:

1. `pnpm --filter api run build` and copy `.env.example` → `.env`.
2. Set all required variables above; restart the process (they are read once at
   startup).
3. Confirm `curl https://<api-domain>/` returns `server started`.
4. Send both provider test events from their dashboards and confirm `200`.
5. Place one test order end to end and confirm both the order email and the
   refund/cancellation email reach the admin mailbox.
6. Call `GET /api/website/user/phone-auth/config`; `available` must be `true`,
   then confirm the Graph token is live with the check in 3.3.

# 5. Security notes

- Rotate a secret by adding the new one in the dashboard, updating the env var,
  restarting, then deleting the old one. Both webhooks accept one secret at a
  time; Resend tolerates a short overlap via multiple `v1,` signatures.
- Signing secrets are server-only. Never log them, commit them, or ship them to
  `NEXT_PUBLIC_*` variables.
- Both receivers are unauthenticated by design — the signature is the
  authentication. Do not add a body-parsing middleware ahead of them and do not
  proxy them through anything that rewrites JSON.
- The email log stores rendered message bodies, including OTP emails, for admin
  preview and resend. Restrict admin access accordingly.
