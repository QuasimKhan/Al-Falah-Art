# Design

## Context

The tracked tree contains five active changes, no archived capability specs, and no openspec/AGENTS.md or project.md. The local config selects spec-driven. The release combines the following audit findings with the remaining hosted and hardware checks in the earlier verification records.

| Surface | Finding and dependency |
| --- | --- |
| App, renderer, returnPath | SSR and browser classify paths separately from the router. Developer and cart entries need both policies. The existing credit points to an unconfirmed LinkedIn URL. |
| MainLayout, Navbar, Enquiry, forms, React Query | Language and auth mount in the shop shell. ProductDetail wraps print checkout. Preserve offline mutation policy, native dialogs, existing slider and form drafts. GET timeouts currently terminate retries. |
| API middleware, Google, staff | Helmet, signed CSRF, allowlist rechecks, raw webhooks, request diagnostics and query allowlists exist. Suspension needs a durable token generation. Extend strict query rules alongside new endpoints. |
| Mongo, files, records | Uncapped pool, customer histories, samples scanning all products, five in-memory 20 MiB attachments per request and browser PDF rendering threaten the free instance. Existing stock claims, coupons and settlement use transactions. |
| Jobs and hosting | Worker passes already skip overlap and drain on termination. Uploads have expiring leases. Health aliases disagree on DB failure. The probe script expects distinct liveness and readiness. CI tests isolated SSR, Docker and replica-set journeys. |
| Catalog and sales | Tier prices and legacy rupee conversion exist. Fee is hard-coded zero. Order, inventory, proof, outbox and ledger all assume one product. There is no cart, verified rating, automatic bundle or behavioral event collection. |
| Outstanding evidence | Older changes leave live host/registration checks, staff identities, product media, font traces and real-device review open. No inferred facts, edits to previous checklists or live data operations. |

## Goals / Non-Goals

Keep existing single-job and legacy contracts readable. Isolate private data from SSR, public metrics and logs. Support bounded work on one API instance. Exclude automatic deployment, live provider calls and any assumption that real content is approved.

## Decisions

```text
User 1 ---- * Order (checkoutId groups item jobs) * ---- 1 Product ---- Category
                |---- StockReservation ---- InventoryItem
                |---- Proof (print only)
                |---- Payment ---- GatewayEvent
                |---- Review ---- ReviewVote
SiteSettings ---- quote ---- Order + Payment snapshots
Promotion ---- usage per buyer ---- checkout
Event (TTL) ---- DailyMetric                  Admin ---- Audit
```

Use existing per-job ledger and fulfillment actions. One transaction places a bounded cart with independent shipment charges and payment links disclosed per item. A shared order state would couple ready dispatch to proof approval. Prepare files and quotes before the transaction, check revisions and reserve stock and uses inside, never call external providers inside retryable writes. Reject stale inputs with 409. Replays require matching owner, key and request fingerprint.

```text
Placed = PENDING_ADVANCE
ready -> CONFIRMED -> READY_FOR_DISPATCH (packed) -> DISPATCHED -> COMPLETED
print -> ARTWORK_REVIEW <-> ARTWORK_CHANGES_REQUIRED -> review
      -> DESIGNING -> PROOF_SHARED <-> revision/redesign
      -> APPROVED_FOR_PRINT -> PRINTING -> QUALITY_CHECK -> packed -> dispatched -> completed
pickup replaces dispatch with READY_FOR_PICKUP -> COMPLETED
cancellation -> release or refund pending -> refunded
review -> PENDING or PUBLISHED -> HIDDEN / REJECTED / soft deletion
```

Select a quantity tier, suppress reference prices at or below unit, then evaluate any coupon. Choose at most one compatible campaign by priority and stable ID. Apply it to eligible spend after coupon deductions and allocate to lines without rounding loss. Base = unit × quantity − discounts + shipment + taxes. Split at the configured advance, rounding half up and assigning remainder to balance. Let N = bps × (10000 + gstBps), D = 100000000, N < D/5. Additive = round(base × N / D), gross-up = ceil(base × N / (D − N)), hybrid adds the flat charge, absorb = 0. Clamp applicable nonzero payments and keep GST within collected fees. Persist basis, terms version, components and refund policy with new commitments. Never reprice history from current settings. For multi-item conditional discounts, freeze the participating job count. Recheck those advances before consuming stock. An expired advance releases unstarted free gifts. Paid siblings require manual reconciliation.

All endpoints below use /api/v1. Requests use existing session and CSRF middleware for private writes. Return success/data or typed 4xx errors. Staff routes require current allowlist membership.
- POST /orders/estimate and /orders retain single-job compatibility. POST /cart/estimate accepts item selections and returns line quotes and revision. POST /cart requires a submission key and matching revision and returns item order IDs.
- GET /promotions returns scheduled presentation rules. Staff manage /admin/promotions and calculate sample prices with POST /admin/promotions/preview. Signed-in buyers use /reviews for completed jobs, /reviews/prompts for reminders, and vote or edit by ID. Public reads expose only published fields. /admin/reviews handles moderation.
- POST /events/batch accepts bounded typed events. /admin/analytics accepts date ranges. /admin/users exposes controlled segments and account actions. Private staff mutations record actor, action, target and time without request payloads.
- Keep promotion and review scheduling in the shop shell, subordinate to active dialogs. Route-split staff reports and profile. Retain native keyboard behavior and three-script layout.

## Risks / Trade-offs

Separate payments increase actions per cart. Show line totals and payment status before and after placement. Transaction conflicts require fresh quotes. Browser storage may be denied, so guard access and keep sensitive drafts in memory. Free host sleep delays scheduled work. Keep durable claims, cap batches and reconcile after wake. Server-side PDF work needs a larger host or browser print fallback.

## Migration Plan

Back up and rehearse with a local replica set. Default missing fulfillment to print, run the guarded dry run then apply, build unique and TTL indexes, deploy compatible API before web, and leave fees and campaigns off pending approval. Pause new checkout before rolling back. Preserve all receipts and reconcile open holds and payments with the compatible API before reverting readers.
