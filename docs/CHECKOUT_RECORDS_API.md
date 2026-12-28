# Checkout, records and alerts

Paths below follow `/api/v1`. Use the signed-in session and current CSRF header for account and staff writes. Staff requests additionally require admin authorization. A tracking token grants access only to the corresponding public view and permitted proof decision. Treat these links and signed downloads as private.

## Checkout

| Request | Inputs and recovery |
| --- | --- |
| POST /orders/estimate | Use productId, quantity, fulfillmentMode and applicable stockVariant or choice and couponCode. Display the returned totalPaise and advancePaise and retain revision. |
| POST /orders | Send multipart fields with Idempotency-Key, expectedRevision, expectedTotalPaise, expectedAdvancePaise and current formSchemaVersion. A 409 QUOTE_CHANGED requires a fresh review. A 400 FORM_ISSUES includes step and fieldErrors. Fix those fields while preserving compatible answers. |
| GET /orders/submission | Send the same Idempotency-Key header. The signed-in owner receives data containing id, orderNumber and state or null. After an ambiguous result check this before resubmitting unchanged content with the same reference. |
| GET /admin/orders/:id/payments/offline | Check the counter receipt with the original Idempotency-Key before another POST. Resolve unknown receipts before collecting more money. |
| POST /admin/orders/:id/dispatch | Send carrier, trackingNumber and optional trackingUrl. A malformed carrier URL returns 400. A closed or unpaid job returns 409. |

## Enquiry proofs

Staff GET /enquiries/admin accepts q, status, payment and positive page. The response has 24 rows at most and pagination.hasMore. GET /enquiries/admin/:id returns proofVersion, canUploadProof, the form snapshot and submitted answers. Check revisionNote when changes were requested.

| PATCH path | Body |
| --- | --- |
| /enquiries/admin/:id/proof | Multipart proofImage, proofVersion and optional adminNotes |
| /enquiries/track/:trackingToken/revision | JSON proofVersion and trimmed note of 1–2000 characters |
| /enquiries/track/:trackingToken/approve | JSON proofVersion |

A first upload uses version 0. An older unnumbered proof counts as version 1. Fetch the latest version from GET /enquiries/track/:trackingToken. On 409, review the latest file before another decision. An invalid token returns 404.

## Staff records

POST /records/:id/renew requires a boolean legacy and integer expectedVersion from the current record's __v. A single update changes the token, increments the revision and records actor and time. Refresh all link displays after success or conflict. GET /records/receipt/:token serves HTML or PDF with format=pdf.

GET /records/export uses scope=orders by default. Choose enquiries for legacy status or all for explicit combined history. Current results support q, payment, state and inclusive from and to dates in Asia/Kolkata. Use comma-separated modern states or one exact legacy stage. Combined history accepts dates without queue filters. Individual exports use id and the corresponding scope.

Use preview=1 to receive count, overLimit and selection. Counting stops at 501. For 1–500 rows repeat the filters with selection and format=print, csv or pdf. An empty download returns 404. Invalid ranges and excessive size return 400. Changed selection returns 409 and requires a new preview. GET /admin/metrics uses month=YYYY-MM for Indian order creation and settlement periods.

## Communications

GET /notifications returns unreadCount for the recipient and a page of up to 20 rows. Pass pagination.nextCursor as cursor. PATCH /notifications/:id/read is idempotent for the recipient and returns 404 for another account.

POST /mail/campaigns accepts a UUID key, subject and body. Review the returned count, subject and body. POST /mail/campaigns/:id/send requires confirm=true and the matching preview UUID. For a provider outcome in doubt use POST /mail/resolve/:id with kind (email or campaign), updatedAt, evidence (8–500 characters) and outcome (accepted or not-sent) only after provider verification. On 409 refresh before deciding.

Contract fixtures live in server/src/controllers/submission.test.ts, financialViews.test.ts, server/src/services/orderViews.test.ts, outbox.test.ts and server/src/middlewares/apiInputs.test.ts. Use the synthetic configuration and isolated test doubles for these checks.
