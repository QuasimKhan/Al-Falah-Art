# Design

## Context

The current Express API serves two payment paths. The legacy enquiry tracker uses a token and rupee snapshots. Account orders use sessions, CSRF, integer paise, staged production and transaction-backed stock holds. Both checkout handlers currently wait for later reads. The raw-body webhook drives settlement, and the legacy handler can set Payment Confirmed on an advance. Neither model persists the requested complete financial summary. Admin queries poll separately.

The current branch contains partial Purple Card work. The active product was observed at `purple-card` with an unclassified category and no templates. The old slug returned 404. Client history and the product's missing design method are distinct problems. Do not infer aliases from similar names. Existing draft code for aliases, recent IDs, studio requests and product brief overrides needs end-to-end verification and targeted product setup.

The storefront already uses SSR, React Query and shared contracts. The API already has payment indexes, a per-order write lock, proof versions, stable submission keys, stock expiry, a milestone worker and an email queue. Extend these components. See [the proposal](proposal.md) for business scope.

## Goals / Non-Goals

Keep one authoritative quote and one settlement calculation for each commercial record, with compatible adapters for existing links and historical values. Keep production transitions, financial status and delivery events independently observable. Retain the existing manual refund workflow. Automatic WhatsApp sending, automatic refunds, a tax calculation engine and a provider switch for checkout are outside this change.

## Decisions

### 1. Verify immediately and settle through one service

Both checkout callbacks post the Razorpay order ID, payment ID, signature and local checkout reference to `POST /api/v1/payments/verify`. Require authenticated ownership and CSRF for account orders or a matching legacy tracking capability for legacy payments. Validate IDs before lookup and bind the payment to its stored order or enquiry. Use the stored provider order ID in the HMAC, compare in constant time, and independently fetch the provider payment outside the MongoDB transaction. Confirm payment ID, order ID, INR, expected paise and capture. Never accept a client amount. See [Razorpay checkout verification](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [payment lookup](https://razorpay.com/docs/api/payments/fetch-with-id/).

Keep raw-body [webhook verification](https://razorpay.com/docs/webhooks/validate-test/) ahead of JSON middleware, using the distinct webhook secret. Once authenticated, both paths submit the same settlement facts. A valid signature alone cannot establish captured funds. Return a committed summary for a successful or replayed capture, a pending result with bounded server reconciliation for authorization or temporary provider failure, and a non-retryable error for invalid credentials or mismatched ownership.

    checkout callback ----> verify signature + fetch payment --+
                                                              |
    signed webhook -------> validate event -------------------+--> settle once
                                                              |        |
    reconciliation -------> fetch current provider state -----+        v
                                                       commit transaction
                                                              |
                                        +---------------------+-----------------+
                                        v                     v                 v
                                  payment history       stock + order      durable events

Use the provider event ID to deduplicate transport, payment ID to deduplicate funds and provider order ID to guard one accepted capture. Reuse the existing unique indexes and add a unique partial constraint for unresolved capture identity. An unsuccessful event for a payment must not consume its future success identity. Preserve distinct excess captures for investigation. On duplicate-key conflicts re-read and compare immutable facts before returning success.

All financial writes lock the parent order or legacy enquiry first. Within one retryable transaction re-read the payment, verified ledger, held stock and current state. Validate the still-payable obligation. Apply receipt, hold confirmation, production transition, summary, audit entry and event keys atomically. Counter payments, refunds, expiry and cancellations use the same ordering. A settled replay returns current totals even if production has advanced. Expired holds, mismatched money, closed orders and excess captures enter staff review once without credit. No network calls inside transaction callbacks.

### 2. Separate a payment attempt from the payable amount

Reserve one active payment slot by parent, purpose and current obligation, with amount, currency, idempotency fingerprint and a short initialization lease. Two concurrent creates converge on one provider order. The loser receives the existing checkout or an initializing response with automatic retry. Persist a unique receipt reference before calling Razorpay. Reconcile an ambiguous create by reference before attempting another create. Include legacy checkouts in these constraints.

Dismissal or failure closes the UI attempt. Retry immediately resumes an eligible provider order. A client dismissal alone cannot certify failure. On confirmed expiry or terminal failure, atomically retire the slot and replace it only while the order and stock remain valid. Deal with abandoned initialization via a leased recovery worker. A failed attempt followed by capture still settles if the original obligation remains valid. Serialize cash against live online attempts, including a second read after provider reconciliation. A genuinely uncertain debit displays a checking state with retry and support, never a second uncontrolled checkout.

### 3. Derive the financial summary

Persist `amountPaid` and `balanceDue` as integer paise. The fields are compatible aliases of the existing settled and outstanding summary. Normalize legacy rupees once using recorded currency units. Count verified receipts, including offline entries, net of verified reversals exactly once. Keep original captures and separate reversal history for audits. Calculate from payment records on every settlement, refund or void and during repair. An atomic recomputation tolerates replay better than accumulating increments.

| Condition on an active sale, in order | paymentStatus |
| --- | --- |
| Total less net paid is zero or less | Fully Paid |
| Net paid equals zero | Unpaid |
| A positive configured advance below total is exactly met | Advance Paid |
| Any other positive amount below total | Partially Paid |

Clamp due to zero. Flag historical overpayment for review. For void states set collectible balance to zero and display cancellation or refund first. Never infer a sale from a void. Active zero-price orders need no provider payment. Persist `status = Payment Confirmed` on full payment separately from `Order.state`. A settled advance progresses only from pending advance to artwork review. Preserve downstream production states on late events. For legacy enquiries keep the original lifecycle stage during migration, add a separate production stage when required, and expose Payment Confirmed for full payment. An advance-only legacy record stays advance-paid with a distinct remaining obligation and must never prompt for that advance again.

Use a shared summary and history component for account orders, legacy and modern tracking and admin. Feed the verified result directly to the active query and invalidate order detail, proofs where needed, tracking, my orders, admin search pages, operations, customer dues and metrics. Browser-local invalidation cannot refresh another computer. Publish committed event IDs through an authenticated server-sent event stream backed by a short-lived database change log. Broadcast minimal identifiers to authorized sessions only. Re-fetch on reconnect and poll at most five seconds apart while active and disconnected. Tokens remain outside event payloads and logs.

### 4. Product configuration and reproducible quotes

Use stable product, variant and option IDs. Store an ordered gallery with cover, captions and asset references. Keep `imageUrl` as a cover compatibility field. Extend the existing category form renderer and allow a product to inherit, replace or explicitly clear category fields. Use an explicit form kind and design policy, independent of the product name. Choose product then category defaults. Keep explicit template-only rules intact. Add a publish-readiness check and show setup instructions where a configuration is incomplete.

Apply an idempotent, guarded catalog correction to the verified active Purple Card record during implementation. Verify the prior slug is free, register it as an alias and enable studio request or customer artwork with the wedding brief. Leave other products, stock and prices unchanged. Exact identifiers take precedence, even for hidden items. Redirect old links to the canonical route in SSR and client navigation. Resolve recent IDs in one bounded active-only request. Preserve the selected design path across sign-in. Validate source and form again at submission. Exclude controls hidden by a change of source from the payload.

Each sellable combination refers to one stock key and a price list, shared by size when appropriate. Preserve existing single-product slabs when variants are absent. Tiers are inclusive and non-overlapping. Select the exact combination before quantity lookup. A missing variant or uncovered quantity blocks quoting. The staff editor uses rupees, familiar labels and an explicit unit for each rate. Show GSM as optional secondary text.

Custom sizing is opt-in. Choose the pricing method per product. For flex and banners, default to area rates per square foot by material, backing and quantity tier. Convert fixed-precision dimensions to inches and calculate width times height divided by 144. Multiply by the rate and round half up once to integer paise per piece, then multiply by quantity. For sheet products, choose the smallest fitting configured sheet for the same options. Permit rotation only when enabled. Break ties by stable sheet ID. A single area formula would underprice paper waste. Reject dimensions outside bounds, missing prices, unsafe integers and unavailable combinations. Preserve both requested size and billable size.

Extend the shared estimate and submission contracts with option IDs, dimensions and a quote revision covering relevant product, category, stock eligibility, coupon and settings changes. Re-evaluate from authoritative inputs at commit. Reject an altered quote with current values and request reconfirmation before commitments. Persist labels, measurements, unit rate and basis, quantity, discounts, platform fee, charge, totals, customer and brand snapshots. Never rebuild a historical price from current catalog data.

### 5. Delivery and dates

Use one delivery calculation for quotes, submissions and legacy adapters. Keep existing flat and weight settings, bounds and missing-weight validation. The settings label Delivery charge maps to the existing flat paise value. Import older flat rupee settings only when modern configuration is absent. Pickup always costs zero. Calculate the advance against the saved full total. Display the charge separately everywhere.

Use calendar days in the shop time zone, initially Asia/Kolkata. Add product `estimatedDays` or global processing days to the order date, then global transit days for courier only. Retain an explicit zero-day override. Store ready and delivery dates as calendar dates and event timestamps in UTC. Show estimated dates before submission, reconfirm on date changes and preserve accepted dates. Guard admin date changes with current order revision, valid stage, reason and chronological checks. Append history and notify after commit.

### 6. Tracking, receipts and exports

Preserve existing links and resolve modern and legacy tokens without guessing by ID or length. Generate strong random tokens for new records. For authenticated owners, obtain the matching tracking capability through owned order data. Receipt access requires that token or authenticated staff authorization. A token grants only the intended tracking and receipt scope, never unrestricted artwork or admin access. Use private no-store responses, no-referrer, uniform invalid-link errors, rate limiting and redacted access logs. Keep tokens out of analytics, exports and third-party assets. Support revocation and reissue.

Create an order-record projection shared by screen, print, PDF and CSV. Store branding and customer details at purchase, retain an immutable logo version and omit absent optional fields. For older records flag missing historical identity and use a clearly identified current letterhead if necessary. Generate downloadable PDF on the server using print HTML and a pinned headless Chromium build with embedded Latin, Devanagari and Urdu fonts. Browser shaping supports mixed scripts better than hand-positioned PDF glyphs. Disable scripts and external requests, escape customer content and permit only vetted local logo bytes. Limit render concurrency and range size, queue bulk jobs and expire private output. A failed logo or PDF renderer leaves a printable text view.

Use admin-only filters for order creation date, financial and production states or one job. Date ranges are inclusive in shop time with an exclusive next-day upper bound. Record the filter and as-of timestamp. Read all pages consistently. Separate sales, transactions and history sections or CSV files using stable IDs. Avoid joining payments into duplicated line totals. Quote fields, neutralize spreadsheet formulas, retain Unicode, format currency clearly and audit actor, range and result. A receipt records payment and makes no assertion of tax compliance.

### 7. Durable notifications and consent

Write durable events in the same transaction as creation, state change, proof decision, ETA change and each settlement. Initial submission and balance settlement need their own keys because neither reliably triggers the existing state-change hook. Reuse leased jobs with unique event, recipient and channel keys. Send outside requests with bounded timeouts, backoff, rate-limit handling, terminal failures and staff retry. Store delivery outcomes without raw tokens or API keys.

Use server-only `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` and `BREVO_SENDER_NAME` with the [transactional REST endpoint](https://developers.brevo.com/reference/sendtransacemail). Update environment validation so optional email configuration cannot prevent startup. Support explicitly selected existing SMTP deployments. Use one transport per attempt and never silently send on a second transport after an ambiguous response. Render escaped responsive HTML and text from the committed event. Link to protected tracking, proof review and receipts instead of embedding expiring private file URLs. Check current admin authorization at delivery. Use typed events for a future WhatsApp adapter, with only manual drafts today.

Marketing has separate permissions, audience and delivery records. Default `emailOptIn` to false. Record affirmative consent, normalized address, source, time and withdrawal. A changed address requires fresh consent. Use signed purpose-bound unsubscribe links, a confirmation page and an idempotent one-click POST. Authenticate and deduplicate [Brevo suppression events](https://developers.brevo.com/docs/marketing-webhooks). A suppression wins over a stale local opt-in. Recheck consent, deduplicate recipients and synchronize a dedicated campaign list immediately before [creating](https://developers.brevo.com/reference/create-email-campaign) and [sending](https://developers.brevo.com/reference/send-email-campaign-now) a confirmed campaign. Block dispatch on unresolved suppression sync. Persist provider campaign IDs and reconcile uncertain requests before retry. Provider-accepted messages cannot be recalled, so suppress subsequent dispatches immediately.

### 8. File lifecycle

Share allowed types and limits between forms and the API. Decode bounded JPEG, PNG and WebP images and validate PDF structure beyond its prefix. Keep the current maximum of five order files, 20 MB each, one proof or correction and 10 MB public photos. Enforce limits at proxy, multipart parser and service. Use authenticated raw PDF storage with a correct file extension and authenticated image storage for private artwork. Keep catalog photos and logos separate. Authorize fresh inline or attachment links by asset owner and purpose. Sanitize filenames and match content headers to inspected bytes. Use document cards for PDFs and accessible fallback states. Revoke local preview URLs. Remove staged assets on failed writes and reconcile orphans without deleting shared historical media.

## Risks / Trade-offs

- Duplicate or delayed events → Keep payment and event uniqueness independent, retain a manual conflict queue and reconcile pending attempts periodically.
- Incomplete legacy payment evidence → Preserve source records, flag uncertain captures for staff and never manufacture successful receipts.
- Stale prices or unavailable stock → Revalidate the accepted quote and reservation together, returning a specific recovery step.
- Sensitive links escaping through PDF, jobs or messaging → Scope access, redact logs, audit exports and require deliberate recipient confirmation.
- Large PDFs or campaign outages → Isolate queues and concurrency, retain printable fallback and fail closed on promotional consent.

## Migration Plan

1. Back up and restore an isolated copy. Inventory duplicate provider IDs, active slots, blank addresses, legacy units, orphaned tokens, alias collisions and historical price gaps. Resolve conflicts before enforcing indexes.
2. Deploy additive schemas, compatible readers and disabled provider dispatch. Backfill normalized summaries, snapshots, legacy status mappings and opt-out defaults with dry-run counts, checkpoints and repeatable writes. Suppress customer notifications for historical replay.
3. Compare summaries against authoritative receipts and review differences. Enable shared settlement for both verification paths together. Then enable catalog overrides, date promises, documents and event subscribers. Use sandbox accounts and an internal consented campaign before enabling public delivery.
4. On rollback, pause new writes, campaigns and workers. Drain or retain verified events, keep webhook ingestion durable and disable new entry points. Restore compatible readers and reconcile in-flight receipts, new production states and sent campaigns before resuming. Restore a backup into a separate database only when required, replaying later financial facts under the same uniqueness constraints.
