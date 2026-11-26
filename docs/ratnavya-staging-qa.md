# Ratnavya catalog import and staging QA

Tested on 26 November 2026 with an isolated MongoDB staging database, a local storefront and API, and Razorpay Test Mode. Shiprocket was used for read-only quotes. Production catalog writes were limited to the necklace import.

| Check | Result | Evidence |
| --- | --- | --- |
| Production necklace import | 14 new drafts, 1 existing product preserved | The 14 drafts reference 55 R2 WebP objects. Each image URL returned HTTP 200 with an image content type before its draft was inserted. Royal Temple Necklace already existed and retained its listing and media. |
| Guest checkout | Tested paths passed | A guest created an order without signing in. Retrying the same request returned the same order, and access to its confirmation required the guest token. The entered address persisted after reload in mobile Chrome emulation. |
| Geocoding and shipping | Tested paths passed | The API resolved a known PIN and Indian coordinates, rejected invalid input, and returned no match for an unknown PIN. The mobile UI allowed manual entry after a denied location request and simulated PIN timeout. The guest order shipping charge matched the real Shiprocket estimate, and the API rejected an unserviceable PIN. |
| Payments | Sandbox capture and refund passed | A Razorpay test card payment confirmed the guest order. Repeating verification left inventory unchanged. An admin refund reached processed status at Razorpay and was verified through the admin endpoint. Signed staging fixtures covered amount mismatch, decline, late capture, duplicate capture, and an out-of-order failure. |
| Admin product upload | Passed | One authenticated multipart request converted and uploaded four PNGs to R2 in 4.47 seconds. The draft referenced four publicly readable WebP objects. The test assets were removed afterward. |
| OTP sign-in | Open | Customer email and phone OTP sign-in routes are absent. Existing OTP routes support other flows, including email verification and password reset. A phone OTP delivery provider and test destinations are needed for sign-in delivery QA. |

The source details files omit price, weight, color, stock, and delivery estimates. The new products are drafts with zero sellable inventory. Fill in the commercial and delivery details before activation.

Launch remains on hold. Concurrent payment processing, externally delivered webhooks, real-device purchase testing, and live payment and settlement verification remain open.
