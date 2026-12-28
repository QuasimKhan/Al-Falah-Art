# Proposal

## Why

Customers can be charged or recorded twice after ambiguous retries, and a captured debit can escape reconciliation when stock expires. The same audit found private links in logs, edits that overwrite newer catalog data, and gaps between what customers see and what staff can resolve.

## What Changes

- **Code** — Stabilize money, reversals, checkout, customer isolation, OAuth and upload integrity first. Then repair navigation, contracts, staff recovery, language support, keyboard use and layout.
- **BREAKING** — Require explicit versions and quote acknowledgement after clients migrate. Stage new list envelopes, reduced private projections, stricter validation and authenticated logout with compatibility tests before enforcement.
- **Manual catalog and assets** — Verify three category names, two product names and one cover by ID (H03–H05, H08–H09, H12). Require confirmed founder identity for H10. Keep content edits separate from application releases.
- **Environment** — Verify actual hosting, HTTPS proxy, origins, callback, public API base, provider settings, access logs and readiness. Treat Render/Vercel and the repository’s Nginx deployment as separate profiles.

### Audit totals

| Primary classification | P0 Critical | P1 High | P2 Medium | P3 Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| BUG | 4 | 13 | 0 | 1 | 18 |
| SECURITY | 2 | 2 | 0 | 0 | 4 |
| PAYMENT/MONEY | 6 | 4 | 0 | 0 | 10 |
| BROKEN-LINK/REDIRECT | 0 | 9 | 0 | 0 | 9 |
| UI/UX | 0 | 0 | 10 | 0 | 10 |
| A11Y (WCAG) | 0 | 0 | 6 | 0 | 6 |
| I18N/RTL | 0 | 0 | 4 | 0 | 4 |
| DATA/CONTENT (DB/CMS) | 0 | 0 | 6 | 0 | 6 |
| CONTRACT-MISMATCH | 0 | 15 | 0 | 0 | 15 |
| INFRA/DEV-PROD | 0 | 1 | 0 | 3 | 4 |
| **Total** | 12 | 44 | 26 | 4 | 86 |

Each ID counts once by primary impact. The 86 items include the 16 requested homepage checks, including six conditional content actions. H11 needs viewport confirmation. These are audit findings and acceptance targets, with no assertion of 86 production incidents. Severity follows consequence if the documented scenario occurs.

## Capabilities

### New Capabilities

- [`payment-settlement`](specs/payment-settlement/spec.md) — Settle online and counter receipts, reversals and outstanding balances consistently. (9)
- [`print-checkout`](specs/print-checkout/spec.md) — Bind reviewed quotes, design choices, uploads and forms to one customer order. (9)
- [`account-access`](specs/account-access/spec.md) — Preserve role boundaries, safe returns, session privacy and request limits. (6)
- [`print-catalog`](specs/print-catalog/spec.md) — Publish routable, versioned catalog data with consistent dimensions and rates. (8)
- [`studio-operations`](specs/studio-operations/spec.md) — Support reliable staff queues, catalog editing, settings, stock and proof decisions. (12)
- [`order-records`](specs/order-records/spec.md) — Keep exports, carrier links, record access and business dates consistent. (4)
- [`customer-communications`](specs/customer-communications/spec.md) — Deliver updates to the intended recipient with consent and recoverable outcomes. (8)
- [`print-files`](specs/print-files/spec.md) — Protect selected artwork, previews and the lifecycle of uploaded assets. (3)
- [`storefront-experience`](specs/storefront-experience/spec.md) — Make navigation, home content and product browsing usable across devices and languages. (20)
- [`service-operations`](specs/service-operations/spec.md) — Keep routing, readiness, worker recovery and deployment instructions consistent. (7)

### Modified Capabilities

None published in `openspec/specs/`. This change uses additions and reuses the paths from `extend-print-shop-workflows` and `production-hardening-and-premium-mobile-ui`. Reconcile requirement names and deltas against any changes archived before this one.

## Impact

The [design](design.md) maps the review at `1b6433b` to React, SSR, Express, shared contracts, MongoDB, Cloudinary, Razorpay, Google, SMTP/Brevo and deployment surfaces. The [evidence register](design.md#evidence-register) gives the source, reproduction, remedy and completion check for each ID. The specifications define observable behavior. All 120 tasks in the [six-phase checklist](tasks.md) are pending approval.

Out of scope for this audit are application edits, data or asset changes, migrations, builds that write output, live payments, contacting recipients, deployment and changes to third-party settings. The plan preserves historical jobs and published links. It introduces no standalone cart, automatic refund issuance or unapproved legal copy.
