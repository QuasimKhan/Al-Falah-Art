# Proposal

## Why

Customers can see a payment prompt after paying or get stuck on an invitation with no templates. The studio also needs a consistent way to quote different print materials, promise dates, deliver proofs and reconcile receipts across current orders and older enquiries.

## What Changes

- Verify checkout immediately using Razorpay and reconcile it with webhooks and counter payments. Show the same paid amount, balance, status and transaction history across all views, including full payment without skipping production gates.
- Finish Purple Card ordering through the earlier and current product links. Give customers a choice between studio design from wedding details and uploading a finished file.
- Support general print products, photo galleries, optional product fields, preset and custom dimensions, material labels, backing, quantity tiers and server-calculated prices. Show familiar size comparisons, delivery charges and estimated dates before ordering.
- Add editable shop identity, token-protected receipts, printable PDFs, traceable payment and production history, and filtered PDF and spreadsheet-friendly exports.
- Add asynchronous branded Brevo messages and admin alerts, consent-based campaigns, safe previews and downloads, and mobile contact actions in English, Hindi and Urdu.
- Rehearse the migration with old orders and provider races. Preserve delivery rules, the manual refund process, private artwork access and approval requirements.

## Capabilities

### New Capabilities

- `payment-settlement` covers verified receipts, retries, reconciliation and visible payment status.
- `print-catalog` covers product setup, images, printable options and size-based price rules.
- `print-checkout` extends mobile ordering with both design paths, authoritative quotes and delivery promises.
- `studio-operations` extends production queues with date adjustments, payment filters and customer contact actions.
- `order-records` covers brand settings, order tracking, receipts, history and accounting exports.
- `customer-communications` covers order email, admin alerts, customer consent and promotions.
- `print-files` covers validated file formats, private delivery and previews.

### Modified Capabilities

None are published in the local spec inventory. Two capability paths continue the unarchived `production-hardening-and-premium-mobile-ui` change. Retain its scenarios and merge these additions after that change when publishing specs.

## Impact

The React storefront and admin, shared TypeScript contracts, Express routes, MongoDB models and indexes, durable jobs, renderer and deployment checks change together. Add a server-only Brevo integration and a PDF renderer supporting mixed scripts. Existing order links, legacy rupee records, verified payments and saved prices must remain usable. No data migration, external messages or payment operations occur during planning.
