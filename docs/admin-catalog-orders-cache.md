# Admin catalog, orders and storefront refresh

## Images by color

Select product colors before any upload inputs appear. Each selected color has
four photo inputs. The first photo covers that color; the first selected color
with photos supplies the product cover. There is no separate product image form.
Gift photos appear only for gift products with a selected color.

Existing product photos remain available when editing legacy products. A legacy
gallery is assigned to the first color in the editor. Changes keep the existing
server URLs and upload only new files; the API resolves upload references after
upload and checks every color photo belongs to that product. A color supports
four photos; a request supports 40 new color photos and five gift photos.

## Order controls

The order drawer supports customer/delivery corrections before shipment,
confirmed-to-processing, manual courier booking records, tracking corrections,
shipped-to-delivered, delivered-to-returned, internal notes, cancellation,
COD collection/remittance and the existing payment/refund reconciliation tabs.
Tracking updates require HTTPS links. Status changes are guarded by the stored
state and audited in the same database transaction. They never rewrite captured
payment totals or manufacture refunds. A return requires separate stock/refund
reconciliation. Book courier shipments outside Ratnavya, then record their details.

Run the isolated HTTP regressions without a database or external providers:

```powershell
pnpm --filter api exec tsx scripts/verify-admin-order-controls.mjs
pnpm --filter api exec tsx --tsconfig ../admin-panel/tsconfig.json ../admin-panel/scripts/verify-color-photo-form.mjs
```

## Cache configuration and diagnosis

Set these values in the deployed service settings, then restart/redeploy:

| Service | Variable | Value |
| --- | --- | --- |
| API | `FRONTEND_URL` | `https://ratnavya.in` |
| API | `REVALIDATE_SECRET` | The same long random value as the web service |
| Web | `REVALIDATE_SECRET` | The same value as the API service |
| Web | `NEXT_PUBLIC_API_URL` | `https://api.ratnavya.in` |

Remove `NEXT_PUBLIC_REVALIDATE_SECRET` from the admin service. It is no longer
used and must not be shipped in a browser bundle. Rotate any previously exposed
secret in the API and web services together. Local ignored environment files were
aligned during implementation; this does not change hosted service variables.

The old implementation used a browser secret, missed server requests when it was
absent, reused cache lifetime profiles (which could leave stale content), and
set a 15-minute public homepage header. The fix sends refreshes through the
authenticated API, expires tagged data immediately, revalidates `/`, and lets
Next manage the page cache headers. Banner/homepage saves refresh the web server
directly. MongoDB stores a shared revision so existing browser tabs can refresh
server components after a successful update, even with multiple Next instances.

Use **Home Page → Refresh storefront** to retry after correcting deployment
settings. Failures now show an admin notification. An unauthenticated POST to
`/api/admin/cache/revalidate` must return 401. A successful authenticated refresh
returns the invalidated tags; `/api/website/cache-version` exposes only the public
revision counter and timestamp. Never log or include the secret in screenshots.

Runtime confirmation on the hosted services still requires the matching variables
to be set there. The local `.env` state does not prove their production values.

Reference: [Next.js tag revalidation](https://nextjs.org/docs/app/api-reference/functions/revalidateTag).
