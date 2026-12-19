# Order operations

## Set up the storefront

Under **Settings → Shop details & About us**, add the trading name, contact details, opening hours and logo. Enter only the team information you want to publish, including the owner’s experience, manager’s portrait and editor’s name. JPG, PNG and WebP images up to 10 MB are supported. Choose **Save website settings** and check the About page and footer. New receipts and order messages use the saved shop identity.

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

For a paid cancellation, match the provider payment ID and amount against Razorpay. Issue the full refund in the provider dashboard. Use **Verify refund** on the order after Razorpay finishes processing it. Verification checks the provider record and updates the order. It never sends money. Partial refunds require manual investigation.

## Needs attention

- For an unexpected capture, compare the payment ID, amount, order status and provider history. Check for an already completed refund before taking action. For a confirmed excess or late charge, issue the refund through Razorpay and verify it in the dashboard. Investigate unmatched records before refunding them.
- For blocked stock releases, review the order, hold and stock history before retrying. For failed email deliveries, check Brevo or the selected SMTP provider before retrying. Both queues surface jobs after six failed attempts.
- Check the API logs for the request ID shown in the response header. The reservation and notification workers log failed operations separately. Check unresolved records again after restarting a worker.

## Catalog, inventory and reporting

1. Create an active category under **Catalog → Categories**. Use **General** for stationery. Add the product under **Products** with its photo, minimum quantities, unit prices and shipping weight when applicable.
2. Search for the product and choose **Print setup**. Select how customers provide artwork and which order form to use. Expand the sizes and prices section for size-specific rates. For a template-only print, add an active design under **Templates** before offering it for sale.
3. Use **Stock** for signed quantity adjustments with a reason. Use the stock name from the print size. The name `default` allows untracked sales only when the product has no inventory records. The dashboard flags variants with ten or fewer available units. History lists the latest 100 manual adjustments.

Use **Settings** for coupons, advance percentage, delivery charges and shop details. The dashboard shows all-time verified receipts in paise converted to rupees. Customer dues exclude cancelled, refund-pending and refunded orders.

### Purple Card correction

Build the server and take a catalog backup. From server, run `node dist/migrations/purpleCard.js PRODUCT_ID check` with the active Purple Card ID. Verify the target database and the eligible result. While catalog edits are paused, replace check with apply, then repeat to verify unchanged. Confirm /products/purple-shadi-card redirects to /products/purple-card and both design methods work. Use rollback with the same ID to undo only this correction. The command refuses ambiguous aliases or subsequent manual changes.

### Reconcile receipts

Use a replica set. Before rollout, pause writes and dispatch, take a mongodump backup, and restore it under a separate name. From the built server run `node dist/migrations/settlement.js` to count reference conflicts, missing evidence and expired holds. Review ambiguous receipts against the gateway before proceeding. Run `node dist/migrations/settlement.js order check` and repeat for enquiry. Use apply in place of check after review. Append the printed after ID for each subsequent page of 500 until checked is zero. Re-run from the start and expect zero changes. Paise takes precedence over legacy rupees. The repair writes summaries only and never issues refunds or replays notifications. Reconcile cash and provider totals before enabling collection.

### Payment callbacks

Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET. Subscribe /api/v1/payments/webhook to payment.captured, payment.failed and order.paid using the original body. /api/v1/payments/verify accepts the three Razorpay checkout fields with the owner's session and CSRF or the legacy trackingToken. HTTP 202 means verification is pending. Do not collect a second payment while a debit is uncertain. Check the operations queue for expired reservations and mismatched amounts, confirm refunds in Razorpay before closing a review. Run `BROWSER_TEST=1 RESTORE_TEST=1 npm run test:journey` against the built application for a simulated replay without real charges.

### Sizing and files

In Catalog → Print, open Photos, sizes, prices and questions. Use per-square-foot rates for banners. Three feet by two feet at ₹30 per square foot gives ₹180 per piece. For paper, use the smallest fitting sheet rule. An 11 × 17 inch request fits a 12 × 18 sheet. Set bounds in inches, choose rotation only for compatible designs, and enter inclusive quantity ranges with no overlap. Keep the last upper limit blank for unlimited quantities. Set matching stock names before selling a tracked combination.

Keep private Cloudinary assets authenticated. PDFs use raw assets with a .pdf extension, and JPG, PNG and WebP use images. Enable PDF delivery on the Cloudinary account. Preserve old public IDs for historical jobs. Order files are limited to five at 20 MB each, proofs and revisions to one, and catalog photos to 10 MB. Reject invalid files before uploading. Renew expired download links from the order.

### Private history and exports

The /api/v1/orders/events endpoint uses an authenticated replica-set change stream. Pass event-stream responses through the proxy without buffering and allow the 20-second heartbeat. Clients reconnect periodically to refresh authorization and automatically refresh payment detail while open. Keep access logs free of receipt and tracking paths. Rotate a leaked tracking link using the authenticated, CSRF-protected POST /api/v1/records/ORDER_ID/renew. This also invalidates prior emailed links.

Use Orders → Download order history for date, queue and payment filters. Each report covers up to 500 orders, including legacy jobs. Split larger ranges by date. Times in CSV are UTC. Date filters use Asia/Kolkata. Sum Sale rows only for revenue snapshots, and use Transaction rows to reconcile receipts and reversals. Stage, ETA and Proof rows preserve history. Every export records the actor and result in record_exports. Customer PDFs are receipts, without tax calculations. A missing historical identity uses clearly labelled current letterhead. Run the API image with Chromium, or install Chromium or Google Chrome locally. The renderer uses embedded fonts, blocks network access and allows two simultaneous PDF renders. Use the tracking print view if the PDF service is unavailable.

### Email and promotions

Set BREVO_API_KEY, BREVO_SENDER_NAME and BREVO_SENDER_EMAIL on the API only. Verify the sender in Brevo. Set CLIENT_URL to the public application origin. For existing SMTP installations set EMAIL_TRANSPORT=smtp. Without a mail provider, orders remain usable and jobs retry with backoff. Under Settings → Promotions and email delivery review failures before retrying. For an uncertain result inspect provider activity first. Never replay an accepted job. No campaign runs without explicit confirmation.

For promotions set BREVO_FOLDER_ID to a dedicated campaign folder. No Brevo webhook is needed. Confirm the preview and audience before sending. The worker checks each contact's marketing blocklist via the [Brevo contacts API](https://developers.brevo.com/reference/get-contact-info), records suppressions locally and rechecks consent before dispatch. The audience estimate can decrease at send time. Provider failures stop dispatch. Check Brevo before taking action on an uncertain result.
