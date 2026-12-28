# Order operations

## Set up the storefront

Under **Settings → Shop details & About us**, add the trading name, contact details, opening hours and logo. Enter only the team information you want to publish, including the owner’s experience, manager’s portrait and editor’s name. JPG, PNG and WebP images up to 10 MiB are supported. Choose **Save website settings** and check the About page and footer. New receipts and order messages use the saved shop identity.

Under **Homepage & announcement**, set the heading, description, photograph and optional banner dates. Clear the heading or description to restore the translated default. A banner with a coupon code appears only while that code is available.

Before launch, review **Policies & customer rights** with the business owner and adviser. The site supplies editable defaults for privacy, terms, pickup and delivery, cancellations and refunds. Replace them where necessary with actual data handling, service areas, return costs and refund timelines. Fill in the public grievance contact and verify the four links in the footer. Review the [Consumer Protection (E-Commerce) Rules](https://consumeraffairs.gov.in/public/upload/files/E%20commerce%20rules_1732703966.pdf#page=8) and the [Digital Personal Data Protection Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf) with your adviser.

If another admin saves the settings first, keep a copy of your edits and reload to review their changes before saving again.

### Checkout coupons

Open **Settings → Checkout coupons** to create a fixed or percentage discount. Enter the minimum print subtotal, optional total uses and optional percentage discount cap. Both selected dates are included in Indian Standard Time. Customers can apply or remove one code at a time before choosing artwork or at final review. The server checks it again when placing the order. A cancelled order releases its coupon use.

## Find a job

Open **Admin → Home** and select a queue. On **Orders**, search by order number, product name, customer name, email, phone or tracking number. Search covers all pages. The job sheet shows the order snapshot and attachments. Use **Job sheet** for the A4 production copy and **Download PDF** for the customer receipt. Check proof approval before printing. Open the private template separately when the customer chose a studio design. Signed file links expire after five minutes. Reopen a file from the order for a fresh link.

## Advance, artwork and proof

1. Customers pay the advance online. A verified advance moves the order into **Review artwork**. An order with no advance due goes straight to review. A tracked variant is reserved for 30 minutes while awaiting payment.
2. Open the job sheet. For unsuitable customer artwork, use **Request new artwork** and explain what needs changing. The latest attachment is the correction. The originals remain available. Select **Start design** when the material is ready.
3. Share a private PDF, PNG or JPG proof. Each upload creates a new version. The customer reviews that version, checks names, spelling and dates, then approves it or requests a revision with a note.
4. Upload a new version after a revision request. **Restore design step** is available for older orders in proof review that have no pending proof.

## Production and delivery

1. Use **Start printing** only after approval. This consumes reserved inventory. Start the quality check and mark the order ready once it passes.
2. For pickup, customers can pay their balance online. Staff can record a payment by cash, UPI, card or bank transfer after the order is ready. Check the amount in rupees. Wait for any active online payment to finish or expire. Confirm collection only after settlement and handover.
3. For courier orders the full balance, including shipping, must be settled online before dispatch. Record the carrier, tracking number and optional HTTPS link. Confirm delivery after the customer receives the parcel.
4. WhatsApp opens a draft message. Check the order number and recipient before sending it.

## Cancellation and refunds

A customer or staff member can stop a job before printing by requesting cancellation. This pauses production. An administrator accepts the request. Acceptance releases unconsumed stock and the coupon redemption. Staff can directly cancel an unpaid order awaiting the advance.

For a paid cancellation, match the provider payment ID and amount against Razorpay. Issue the full refund in the provider dashboard. Use **Verify refund** on the order after Razorpay finishes processing it. Verification checks the provider record and updates the order. It never sends money. For partial refunds outside cancellation, use **Refunds under review**. Confirm the job, Razorpay payment ID, refund ID and amount. Collection is suspended while evidence is incomplete or a decision is pending. Wait for provider confirmation if a mismatch is displayed. The service checks the payment and its refund history independently, including after missed callbacks. Do not issue a duplicate refund.

**Waive** reduces the customer's obligation while leaving the original invoice amount and actual net cash intact. **Allow collection** enables the outstanding amount at the normal collection stage of an eligible job. Neither action moves money. Record a reason and check the final confirmation. The decision records the actor and time and cannot be changed through this action. Completed jobs stay closed. The original payment and dated negative refund entries remain in history. An approved cancellation still needs full provider verification on every receipt.

## Needs attention

- For an unexpected capture, compare the payment ID, amount, order status and provider history. Check for an already completed refund before taking action. For a confirmed excess or late charge, issue the refund through Razorpay and verify it in the dashboard. Investigate unmatched records before refunding them.
- For blocked stock releases, review the order, hold and stock history before retrying. For failed email deliveries, check Brevo or the selected SMTP provider before retrying. Both queues surface jobs after six failed attempts.
- Check the API logs for the request ID shown in the response header. The reservation and notification workers log failed operations separately. Check unresolved records again after restarting a worker.

## Catalog, inventory and reporting

1. Create an active category under **Catalog → Categories**. Use **General** for stationery. Add the product under **Products** with its photo, minimum quantities, unit prices and shipping weight when applicable.
2. Search for the product and choose **Print setup**. Select how customers provide artwork and which order form to use. Expand the sizes and prices section for size-specific rates. For a template-only print, add an active design under **Templates** before offering it for sale.
3. Use **Stock** for signed quantity adjustments with a reason. Use the stock name from the print size. The name `default` allows untracked sales only when the product has no inventory records. The dashboard flags variants with ten or fewer available units. History lists the latest 100 manual adjustments.

Use **Settings** for coupons, advance percentage, delivery charges and shop details. The dashboard shows net confirmed receipts from both orders and enquiries. Monthly totals count confirmed payments at verification (creation for historical receipts without a verification date) and deduct confirmed reversals in the period of the reversal. A month can have a negative net. The customer list and customer profiles summarize orders only. Each active order has its own balance. Overpayments cannot pay another job. Cancelled, refund-pending and refunded orders contribute no dues.

A historical Success payment needs a single matching parent, a consistent amount and evidence of a provider payment or recorded counter receipt. Conflicting amounts, missing evidence and receipts without matching jobs are excluded from net receipts. Check the dashboard review count and internal payment IDs. Review the original job, transaction and provider evidence before collecting again. Avoid using an order export filtered by creation date as a report of money received during those dates.

### Purple Card correction

Build the server and take a catalog backup. From server, run `node dist/migrations/purpleCard.js PRODUCT_ID check` with the active Purple Card ID. Verify the target database and the eligible result. While catalog edits are paused, replace check with apply, then repeat to verify unchanged. Confirm /products/purple-shadi-card redirects to /products/purple-card and both design methods work. Use rollback with the same ID to undo only this correction. The command refuses ambiguous aliases or subsequent manual changes.

### Reconcile receipts

Use a replica set. Before rollout, pause writes and dispatch, take a mongodump backup, and restore it under a separate name. From the built server run `node dist/migrations/settlement.js` to count reference conflicts, missing evidence and expired holds. Review ambiguous receipts against the gateway before proceeding. Run `node dist/migrations/settlement.js order check` and repeat for enquiry. Use apply in place of check after review. Append the printed after ID for each subsequent page of 500 until checked is zero. Re-run from the start and expect zero changes. When both units are present they must agree. The repair writes summaries only and never issues refunds or replays notifications. Reconcile cash and provider totals before enabling collection.

### Payment callbacks

Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET. Subscribe /api/v1/payments/webhook to payment.captured, payment.failed, order.paid, refund.created, refund.processed and refund.failed using the original body. /api/v1/payments/verify accepts the three Razorpay checkout fields with the owner's session and CSRF or the legacy trackingToken. HTTP 202 means verification is pending. Do not collect a second payment while a debit is uncertain. Check the operations queue for expired reservations and mismatched amounts, confirm refunds in Razorpay before closing a review. Run `BROWSER_TEST=1 RESTORE_TEST=1 npm run test:journey` against the built application for a simulated replay without real charges.

### Sizing and files

In Catalog → Print, open Photos, sizes, prices and questions. Use per-square-foot rates for banners. Three feet by two feet at ₹30 per square foot gives ₹180 per piece. For paper, use the smallest fitting sheet rule. An 11 × 17 inch request fits a 12 × 18 sheet. Set bounds in inches, choose rotation only for compatible designs, and enter inclusive quantity ranges with no overlap. Keep the last upper limit blank for unlimited quantities. Set matching stock names before selling a tracked combination.

Keep private Cloudinary assets authenticated. PDFs use raw assets with a .pdf extension, and JPG, PNG and WebP use images. Enable PDF delivery on the Cloudinary account. Preserve old public IDs for historical jobs. Order files are limited to five at 20 MiB each, proofs and revisions to one, and catalog photos to 10 MiB. Reject invalid files before uploading. Renew expired download links from the order.

### Private history and exports

The /api/v1/orders/events endpoint uses an authenticated replica-set change stream. Pass event-stream responses through the proxy without buffering and allow the 20-second heartbeat. Clients reconnect periodically to refresh authorization and automatically refresh payment detail while open. Keep access logs free of receipt and tracking paths. For a leaked tracking link, open **Contact, dates and records → Renew tracking link** and confirm the record number. Prior emailed tracking and receipt links stop working immediately. No message is sent. Recheck the recipient before copying or sharing the replacement. A conflict means another staff action changed the record. Refresh before deciding whether to renew again.

Use **Orders → Download order history** to preview all pages of the current search, queue and payment filters. From Legacy enquiries this includes only enquiry results. Choose All history explicitly for both kinds without queue filters. Review the count and creation date range before printing or downloading. Each report covers up to 500 records. Refresh the preview after a concurrent edit. Split larger ranges by date. Times in CSV are UTC. Date filters use Asia/Kolkata. Sum Sale rows only for revenue snapshots, and use Transaction rows to reconcile receipts and reversals. Stage, ETA and Proof rows preserve history. Every export records the actor and result in record_exports. Customer PDFs are receipts, without tax calculations. A missing historical identity uses clearly labelled current letterhead. Run the API image with Chromium, or install Chromium or Google Chrome locally. The renderer uses embedded fonts, blocks network access and allows two simultaneous PDF renders. Use the tracking print view if the PDF service is unavailable.

### Email and promotions

Set BREVO_API_KEY, BREVO_SENDER_NAME and BREVO_SENDER_EMAIL on the API only. Verify the sender in Brevo. Set CLIENT_URL to the public application origin. For existing SMTP installations set EMAIL_TRANSPORT=smtp. Without a mail provider, orders remain usable and jobs retry with backoff. Under Settings → Promotions and email delivery review failures before retrying. For an uncertain result inspect provider activity first. Never replay an accepted job. No campaign runs without explicit confirmation.

For promotions set BREVO_FOLDER_ID to a dedicated campaign folder. No Brevo webhook is needed. Confirm the preview and audience before sending. The worker checks each contact's marketing blocklist via the [Brevo contacts API](https://developers.brevo.com/reference/get-contact-info), records suppressions locally and rechecks consent before dispatch. The audience estimate can decrease at send time. Provider failures stop dispatch. Check Brevo before taking action on an uncertain result.

## Sharing order links

In **Contact, dates and records**, compare the order number, recipient and original phone with the customer's confirmed details. A profile can change between orders. Check the warning if the profile differs. Confirm only the intended order contact to enable Call, WhatsApp and Copy tracking link. If the original contact is missing, do not send a private link based on current profile data. Resolve the identity with the customer through a verified channel first.

## Concurrent catalog edits

Open the conflict comparison to see the original, latest and proposed values of each field in your change. Cancel save to keep editing the draft. Discard draft and reload to accept the latest record. Save my changes reapplies only the listed fields using the version just reviewed. Check the full contents of an edited list such as rates or photos before replacing it. A further conflict requires another review.

## Unexpected refunds

Open the payment review in Operations. Check the original payment, currency, refunded amount and job against the provider. Wait for independent verification. A conflicting or pending result must stay blocked. For an unmatched capture, close the review only after the entire original capture is confirmed refunded. For a cancellation use its dedicated refund confirmation.

For a verified reversal outside cancellation, document the customer agreement and reason. Waive the amount when the studio absorbs it. Authorize recollection only when the customer owes the remainder on an eligible open job. Both choices preserve the net cash and record who made the decision and when. Neither choice initiates a payment. Never reopen a completed job. Check the cash, waiver and balance separately after saving. See the [fixture rehearsal](RELEASE_REHEARSAL.md#payment-recovery-rehearsal-on-isolated-fixtures).

## Staged catalog and private files

Save new uploads within 24 hours from the account that uploaded them. After expiry, upload the file again. A failed save rolls back the link. A one-minute cleanup pass checks expired files against catalog, shop, proof and order history before deleting from the original delivery type. Failed cleanup remains scheduled with increasing delays, up to one hour. Monitor CLEANUP_FAILED counts and the oldest due job. Never remove the managed asset records with a TTL index. Retain all linked files, including superseded proof versions.

## Worker incidents and promotions

Dashboard shows stalled payment checks and queued updates after six failures. Check configuration or provider availability first. Retry check schedules a status lookup only. Retry outbox schedules only the failed business event, retaining successful recipient records. Other events continue independently.

In Settings, open Promotions and email delivery. Confirm the preview subject, body and selected count. New subscribers require a fresh preview. Withdrawals or provider blocks reduce the final audience. If a response is lost, review the existing campaign status before starting another one.

Use Retry only for a definite delivery failure. For an uncertain delivery, use the delivery reference or provider campaign ID to check provider activity and record the evidence. Mark accepted to prevent another send or confirm a verified non-send to allow another attempt. Leave the incident on hold if the result is unclear. Concurrent or stale decisions require a refresh. The record retains the actor, outcome, time and evidence.

### New legacy requests

Use the published Coupon code in the legacy `offerCode` field. Historical Offer codes and platform fees have been retired for new quotes. Old receipts retain their saved rupee amounts. Quote reads do not create settings or redeem promotions.

The signed-in legacy submission endpoint requires an `Idempotency-Key` of 8–128 letters, digits, dots, underscores, colons or hyphens. Retain the key for retries of the same brief, including after a lost response. A changed brief needs a distinct reference. Check for the unique partial index on Enquiry (submittedBy, idempotencyKey) before opening intake. The base-item brief checks stock at intake and remains a request for studio review. Use order checkout to reserve stock or choose variants and templates.

New orders requiring an advance expire after 30 minutes even without tracked stock. A disputed payment stops release for review. After repeated release failures, resolve the discrepancy before using Retry expiry on the dashboard. Pre-existing orders without either a deadline or a stock hold need staff review before cancellation.

### Quote rollout

Ship the client that submits `expectedTotalPaise`, `expectedAdvancePaise` and `expectedRevision` from the last displayed quote before enforcing strict validation. Strict validation is the default. For a staged rollout only, `BASE_QUOTE_COMPAT_UNTIL` may be set to an explicit UTC ISO cutoff. Prior to that instant only base products may omit a revision, and both current amounts remain mandatory. The exception ends at the cutoff even without restart. Remove the variable after rollout. Never auto-submit a changed price. Return to review on `409 QUOTE_CHANGED` and read the current quote again.
### Legacy proof review

Choose **Legacy enquiries** in Work queues or Orders. Search by customer, product or full ID. Open the job and check its saved questions and answers. The internal notes stay with staff. Submit the first proof or a revision against the displayed version. If the customer asks for changes, read their note, prepare the new file and share again. Approval of the current version unlocks payment. After a conflict, inspect the new status and proof before selecting the file again.

### Incident and notification checks

Open an enquiry or order directly from a linked payment incident. For carrier dispatch enter a carrier and tracking number. Leave the optional link empty or supply a complete HTTPS address without credentials. Use a ten-digit Indian number, an Indian trunk or country prefix, or an international number with its leading plus sign for chat and calls. An invalid or absent number disables sharing.

Order updates show a total across all pages. Select Older updates to reach earlier jobs. Retry a failed read from the panel. Opening the same update from another tab preserves the original read time.

See [Checkout, records and alerts](CHECKOUT_RECORDS_API.md) for request fields and recovery responses.
### Preview reviewed content offline

Use `node server/tools/contentPreview.mjs records.json reviewed-manifest.json` only with a supplied offline inventory and a studio-reviewed manifest. The utility reads two JSON arrays and prints changes, skips and counts. It has no mutation mode. No connection to MongoDB or Cloudinary is needed.

Supply each catalog record with resource (category or product), stable id, __v, full name, localizedName and imageUrl. Include similar records to detect ambiguous names. For each target supply resource, id, expectedVersion, reviewed=true and before with all three keys `name`, `localizedName.en` and `imageUrl`. Use null for an absent source. In proposed, include the new name and any existing English override together. Supply verifiedImage for each product and confirmedParty for a political poster. The category cover requires approvedCover matching the proposed HTTPS imageUrl. Combine the cover and name in one reviewed entry for the category.

The data in server/tools/contentFixtures.mjs exercises tests only. Collect full previous values and artwork confirmation independently. If a record changed, obtain a fresh review. Never use preview output as authorization to publish.

Keep the approved manifest, original export, publication results and fresh read in private operator storage. The offline `rollbackPreview(original, manifest, current)` helper compares reviewed changes against that fresh read and proposes inverse fields only if every published field on the matching record still agrees. Keep unrelated fields, including local translations, unchanged. Check the current version again in the editor and stop on conflict. A restored record needs a new review because the version has advanced. Run the preview again after each operation. `node --test server/tools/contentPreview.test.mjs` rehearses this sequence on disposable copies in memory.
