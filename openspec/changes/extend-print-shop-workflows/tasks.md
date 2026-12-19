# Tasks

## 1. Reproduce and unblock Purple Card ordering

- [x] 1.1 Add a fixture for the unclassified, template-free Purple Card and a separate template-only product. Confirm the regression tests reproduce the stale link and blocked design step before the fix.
- [x] 1.2 Finish alias lookup, canonical navigation and bounded recent-product reads by stable ID. Test API, SSR and browser links for both slugs, exact matches, alias conflicts, invalid IDs and inactive or deleted products.
- [x] 1.3 Complete the product form override and studio-or-artwork policy in the shared contracts, admin editor, form renderer, submission validation and job sheet. Test a studio brief without a template, a ready file without wedding fields, switching paths and enforcement on template-only products.
- [x] 1.4 Provide a reversible catalog correction scoped to the verified Purple Card ID. Document the dry run, alias collision checks and rollback. On a restored copy verify that two runs produce one alias, the intended policy and wedding brief, and no price, inventory or unrelated record changes.
- [x] 1.5 Exercise both Purple Card paths on a phone through sign-in, review, submission and staff review. Check the studio job requires proof, a ready file opens privately and unavailable products offer a way back to selection.

## 2. Reconcile existing money and protect concurrent writes

- [x] 2.1 Add legacy and current payment fixtures and a read-only inventory report for duplicate references, ambiguous units, missing evidence, active checkouts and expired holds. Verify the report finds seeded conflicts without changing records or contacting customers.
- [x] 2.2 Implement the shared paise calculator and compatible persistence of amountPaid, balanceDue, paymentStatus and confirmation status. Test ₹0, ₹1,000, ₹1,500 and ₹2,000 paid on a ₹2,000 job, plus a zero-price sale, overpayment, reversal and cancellation.
- [x] 2.3 Separate payment confirmation from production progress on both record types. Test that full payment preserves approval gates and downstream stages, an advance never prompts twice, and closed jobs never regain a collection prompt.
- [x] 2.4 Add transaction-safe parent locking, receipt and event keys, capture review records and active checkout constraints. Verify indexes on a replica-set fixture, including failed-then-captured, duplicated event IDs and two distinct captures for one provider order.
- [x] 2.5 Implement checkpointed repair of historical summaries and legacy stages. Document backup, unit conversion, conflict review and recovery. Run dry, interrupted and repeated passes on a restored copy and reconcile against receipts without double conversion, stock movement or email.

## 3. Verify and settle Razorpay and counter payments

- [x] 3.1 Add POST /api/v1/payments/verify for account and legacy checkout. Test owner, CSRF and token checks, malformed IDs, constant-time signature verification against the stored order ID, provider lookup, mismatched IDs, currency, amount and unconfirmed capture.
- [x] 3.2 Route raw signed webhooks, immediate verification and recovery through one settlement service with provider I/O outside transactions. Race repeated verification, payment.captured and order.paid and assert one receipt, stock confirmation, transition, audit entry and set of event keys.
- [x] 3.3 Serialize offline collections, verified reversals, cancellations and stock expiry with online settlement. Test repeated counter references, simultaneous cash and online payments, expired holds and late captures. Confirm excess funds appear once for review and due never goes negative.
- [x] 3.4 Reserve one checkout per obligation before contacting Razorpay and persist a recoverable provider reference. Test concurrent creates, process interruption and an ambiguous provider response with no second uncontrolled checkout.
- [x] 3.5 Implement leased recovery, immediate resume after dismissal or failure and safe replacement after confirmed expiry. Test authorized-to-captured, failed-to-captured, abandoned initialization, renewed attempts and delayed success after a replacement.
- [x] 3.6 Document the checkout and webhook contracts, configuration, retry states and staff reconciliation procedure. Verify the documented sandbox replay produces a single settlement and rejects forged requests.

## 4. Keep customer and staff payment views current

- [x] 4.1 Post both checkout callbacks to verification and handle pending, success, failure, dismissal and retry. Test the committed response updates the active view immediately and invalidates tracking, order, dues, operations, admin lists and metrics queries.
- [x] 4.2 Share Total, Paid, Remaining, payment badges and dated transaction history across tracking, account and admin views. Check method, reference, outcome and amount for split payments and reversals, and verify fully paid jobs show no advance or balance action.
- [x] 4.3 Publish minimal committed change events to authorized sessions, with reconnect and polling fallback. Test two browsers for updates within five seconds, reconnect after a missed event and isolation between unrelated sessions. Document proxy and stream configuration.

## 5. Handle artwork, proofs and photos safely

- [x] 5.1 Share type, count, resolution and byte limits across browser, proxy and server. Test five order files, one proof or correction, 20 MB private and 10 MB public limits, corrupt images, misleading extensions, invalid PDF structure and public PDF rejection.
- [x] 5.2 Separate Cloudinary public images from authenticated images and raw PDFs. Test renewed links, correct inline and download headers, sanitized filenames, unauthorized access, staged upload cleanup and retention of historically referenced media. Document delivery settings.
- [x] 5.3 Add accessible progress, retries, image thumbnails and PDF cards with View in New Tab and Download to all upload and review surfaces. Check JPG, PNG, WebP, PDF, expired links and missing assets on mobile, including draft retention and local preview cleanup.

## 6. Configure products and price custom sizes

- [x] 6.1 Extend product and category models and editors with unique generated slugs, inherited or cleared form fields, design policies, processing days and publication checks. Test the mixed shop catalog, especially stamp text without GSM, posters without wedding fields and unavailable design options.
- [x] 6.2 Add ordered photo uploads with previews, cover selection, accessible reordering and confirmed deletion. Test saved customer galleries, cover replacement, missing media and legacy single-image products.
- [x] 6.3 Add stable size and option IDs, inch or foot dimensions, familiar size descriptions, optional quality and GSM, backing, finish, color and stock references. Test missing and disabled combinations and verify no substitution across variants.
- [x] 6.4 Build the From / To / ₹ each tier editor with Add price tier and shared size or individual variant rates. Verify inclusive boundaries at 99 and 100 pieces, open-ended tiers, gaps, overlap rejection and old product slabs.
- [x] 6.5 Add custom bounds and area pricing by tier for flex and banners. Test fixed-precision unit conversion and rounding, invalid or excessive dimensions and two 36 × 24 inch prints at ₹30 per square foot totaling ₹360.
- [x] 6.6 Add smallest-fitting-sheet pricing with explicit rotation and deterministic tie handling. Verify 11 × 17 inches selects 12 × 18 for the chosen material, incompatible sheets fail and both dimensions are retained. Document both methods with staff examples.

## 7. Calculate quotes, delivery and promises

- [x] 7.1 Extend Settings with global processing and transit days and unify flat and weight-based delivery for estimates, submissions and legacy enquiries. Test free pickup, a ₹150 home charge on ₹2,000, missing weights and legacy charge conversion.
- [x] 7.2 Compute and persist estimatedReadyDate and estimatedDeliveryDate in the shop time zone. Verify a 1 April order with two processing days and three transit days promises 3 April and 6 April respectively, plus zero-day overrides, date rollover and pickup.
- [x] 7.3 Extend the quote contract with selected options, chargeable size, unit price, quantity, delivery, offer, fees, advance, balance, dates and revision. Test manipulated totals are ignored and every line agrees between estimate and saved order.
- [x] 7.4 Revalidate price, eligibility and reservation at submission. Race stock exhaustion and repeat submissions, then test expired offers, edited tiers, changed dates and hidden products. Verify changed quotes require acceptance and stale requests create no commitments.
- [x] 7.5 Implement both requested hero actions, prominent ready-file upload, quantity pills and custom entry. Verify navigation and sign-in preserve allowed selections without persisting personal wording or files.
- [x] 7.6 Build mobile size comparisons, proportional previews, bounds help, quality labels and live server estimates. Check A4, wall poster, shop board, custom orientation, rapid edits and out-of-order responses. Verify pickup and home delivery lines, dates and totals before submission.
- [x] 7.7 Carry the accepted item and delivery breakdown through review, tracking and staff views. Test the exact free pickup label, paid home delivery, multilingual line breaks and dir="auto" for English, Hindi and Urdu content including proof notes.

## 8. Retain branded records and issue receipts

- [x] 8.1 Add editable shopName, ownerName, shopLogoUrl, shopPhone, shopEmail, shopAddress, gstNumber and tagline with a Cloudinary logo picker. Test the Al Falah Art default, blank optional values, failed logo upload and saved identity.
- [x] 8.2 Persist customer, brand, logo version, product, pricing and fulfillment snapshots and append timestamped attempts, reversals, stage changes, proof decisions and corrections. Test history after product deletion and settings edits and identify missing historical data without inventing it.
- [x] 8.3 Protect receipt and tracking routes with matching revocable tracking capabilities or authorized staff access. Test old and new links, malformed, mismatched or revoked tokens, ID-only access, redacted logs, private caching and absence of artwork access.
- [x] 8.4 Build the shared itemized receipt and tracking print view. Compare brand, customer, reference, date, dimensions, options, quantity, pricing lines, status, receipts, methods, transaction IDs, remaining amount and ETA with the saved record.
- [x] 8.5 Add isolated server PDF rendering with pinned Chromium, embedded fonts and vetted logo bytes. Test mixed scripts, page breaks, hostile markup, blocked remote requests, missing assets, print fallback and safe downloads from tracking. Document renderer setup and limits.
- [x] 8.6 Build admin PDF and UTF-8 CSV exports for one order or filtered dates and statuses with separate sales, transaction and approval histories. Verify shop-time boundaries, pagination, consistent totals, spreadsheet safety, permissions, audit records and private job expiry. Document the export columns.

## 9. Manage orders and contact customers

- [x] 9.1 Implement paginated search, payment and production filters, badges, balance, selected options, delivery and ETA on mobile admin screens. Verify a phone search with Partially Paid finds results across pages without horizontal scrolling.
- [x] 9.2 Require confirmations for destructive actions and enforce revision, permission, transition and proof checks server-side. Race stale changes against approval, cancellation and completion and verify rejected requests preserve inventory and history.
- [x] 9.3 Add per-order ready and delivery date adjustments with a reason, actor and old and new dates. Test chronological validation, stale revisions and closed jobs, and verify tracking and the queued update reflect the new promise.
- [x] 9.4 Add call, copy-link and explicit WhatsApp drafts in English, Hindi and Urdu. Test encoded order reference, scoped link, status, remaining amount and ETA, missing numbers and clipboard fallback without sending any message.

## 10. Deliver Brevo updates and manage consent

- [x] 10.1 Extend durable jobs with committed events, recipient and channel keys, leases and staff retry. Test submission, proof decisions, dates and payments with no stage change, worker restart, duplicate delivery events and skipped historical replay.
- [x] 10.2 Add the Brevo REST transport and document BREVO_API_KEY, BREVO_SENDER_EMAIL and BREVO_SENDER_NAME plus explicit SMTP selection. Test startup without credentials, absent email, provider timeout, rate limiting, retry limits and redacted failure records without blocking business operations.
- [x] 10.3 Render responsive branded HTML and plain text for enquiries, orders, proofs, revisions, approval, payment, production, readiness, shipment, ETA changes and completion. Check protected links, summary amounts and one alert per authorized admin for submission, approval and settlement using a test mailbox.
- [x] 10.4 Record affirmative emailOptIn, address, source and timestamp with default opt-out. Add a signed unsubscribe flow and authenticated suppression processing. Test repeated withdrawal, changed addresses, provider suppressions and independent transactional messages.
- [x] 10.5 Build admin campaign draft, preview, audience count and explicit confirmation. Recheck eligibility and sync the dedicated Brevo audience before sending. Test duplicate addresses, withdrawal after preview, failed synchronization, repeated confirmation and ambiguous provider responses with a fake transport.
- [x] 10.6 Show campaign outcomes and document consent handling, suppression reconciliation and staff retry. Verify the runbook excludes suppressed customers and prevents a second send for an already accepted campaign.

## 11. Verify the integrated release

- [x] 11.1 Register new suites in the existing test scripts and CI as each feature lands. Run npm test and npm run build in client and server, client lint and the isolated server journey suite. Require zero TypeScript errors and successful browser and SSR builds.
- [x] 11.2 Rehearse the full migration and rollback on an isolated copy with dispatch disabled. Verify older links, active payments, opt-outs, checkpoints and immutable snapshots survive replay and balances reconcile before enabling new writes.
- [x] 11.3 Run phone and desktop journeys from both Purple Card links and a custom banner through quote, payment race, proof, production, tracking, receipt and filtered export. Compare the same totals, dates, status and history across customer and admin sessions.
- [x] 11.4 Validate the final implementation against all seven capability specs and run openspec validate extend-print-shop-workflows --strict. Record integration results and remaining operational prerequisites in the release checklist.
