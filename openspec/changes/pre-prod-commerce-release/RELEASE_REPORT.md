# Al-Falah Art pre-production release

**Local candidate · public launch on hold**
Branch `feat/pre-prod-commerce-release`, base `57f47d3`. The changes are in the working tree. No commit, push, merge, live database access, provider transaction or deployment was performed. No environment files were changed.

The [task list](tasks.md) retains two open checks. Hosted memory under representative load and exhaustive failure coverage remain unverified. Use the [deployment and scaling runbook](../../../DEPLOYMENT_AND_SCALING.md) before any launch decision.

## Sequence and changes

The [design](design.md) records the audit, data relationships, transitions and monetary formulas. The sequence puts request safety ahead of writes, prices before incentives, confirmed orders before ratings, and measured events before reporting. The final integration checks exercise those features together.

### 0 · Audit and contracts

Reviewed the five existing change sets, their remaining verification work, application routes, data contracts and hosting configuration. The checkout assumed one print job, private uploads held whole files in memory, the two probes differed on DB failure and no durable generation invalidated a suspended buyer's sessions. The repository had no `openspec/AGENTS.md`, `openspec/project.md` or archived baseline capability specs. Added a proposal, design, checklist and seven capability deltas. Earlier change checklists remain intact.

### 1 · Request safety and hosting

- Unified `GET /api/health` and `GET /api/v1/health`. Connected returns 200, unavailable returns 503. Preserved Helmet, origin checks, raw webhook input, CSRF, identity checks, request IDs, structured diagnostics, worker leases and shutdown handling. Added capacity groups and bounded storage interfaces.
- Pool size defaults to six with a 5–10 range. Memory rate limits can move to Mongo. The production category cache holds at most 32 entries or 1 MiB for ten seconds. Stock and buyer quotes stay outside it. The scheduler runs inline or can be disabled. Redis and a standalone worker still require integration work.
- Replaced full multipart buffers with private temporary files, streamed hashes and uploads, a 256 KiB inspection prefix and response-close cleanup. Limited image and PDF concurrency. Server receipt rendering defaults off on Render. Browser print remains available. PDF validation can still read one entire file into memory. Bounded catalog scans and customer histories and narrowed selected fields.
- Added a React error boundary, guarded storage and focus cleanup. The browser Axios policy retries eligible GET transport failures and 502/503/504 responses with abortable delays of 1, 2 and 4 seconds. A wake message replaces the immediate failure during retries. Writes have no automatic replay. SSR can return 503 when the origin is unavailable.
- Added server runtime `compression@^1.8.2` and development types `@types/compression@^1.8.1`. Level 3 compression is scoped to eligible catalog responses of at least 2 KiB. These packages add no client dependency. CPU cost and real transfer savings on the host remain unmeasured.

### 2 · Products, fees, fulfillment and cart

- `Product` adds fulfillment type, SKU, shipping dimensions, compare-at amount, previous amount and localized offer copy. Existing stock records and shipping weight remain authoritative. The editor hides print-only controls for direct goods. The previous price records the preceding first-tier edit. It is not a verified 30-day minimum. Savings require a reference above the selected unit price. Staff still need evidence for prices and claims.
- `SiteSettings.feeConfig` supports disabled/absorb, additive percentage, gross-up, flat and hybrid modes, a localized disclosure, min/max, payment channel, per-installment or advance-only behavior and refundability. Integer paise and BigInt intermediates keep percentage and ceiling operations exact. The effective rate must be below 20%. New `Order`, `Payment` and legacy `Enquiry` records retain applicable `feeBreakdownSnapshot` values. Cumulative allocations preserve totals across split counter payments. Existing financial history is never repriced.
- Default recovery is disabled. The 200 bps rate with 1800 bps GST on that fee produces 236 paise additive or 242 paise gross-up on a 10,000 paise single base. Contract rates, tax treatment and permitted pass-through require business confirmation. General item tax stays zero in this calculation. The receipt is not a tax invoice. Refundable cancellation needs a confirmed full reversal. Non-refundable fees may remain only at the frozen amount. Other partial reversals need review.
- `Order.checkoutId` groups separate item jobs. Each job has its own shipment charge, advance, balance, stock, proof requirements and receipt. The cart discloses separate payments before submission. A single MongoDB transaction reserves and places up to ten items with five total attachments. The server recomputes quotes, checks revisions, scopes submission keys to the buyer and verifies replay fingerprints. The client checks for an existing order after an uncertain response. Ready items persist in tab storage. Private customized files survive only in the open page session.
- Ready orders follow `PENDING_ADVANCE → CONFIRMED → READY_FOR_DISPATCH → DISPATCHED → COMPLETED` or pickup. Print jobs retain the artwork, proof, approved production and quality steps. Staff queues, communications, customer views and receipts distinguish the two.
- Added browser `/cart` and API `POST /cart/estimate` and `POST /cart`. All API paths in phases 2–5 are relative to `/api/v1`. Extended the existing single-job estimate, placement, recovery, catalog, settings, stock, payment, webhook, refund, reporting and fulfillment paths. `GET /orders/submission` uses the saved submission key.
- Added Order indexes on `checkoutId`, `(createdAt desc, productSnapshot.productId)`, `(customerId, _id)` and `(userId, state, reviewedAt, createdAt desc, _id desc)`. Payment adds `(userId, createdAt desc)` and three status indexes paired with `verifiedAt`, `refundedAt` and `reversals.at`. The dry-run migration defaults only missing product and order fulfillment types to `PRINT_CUSTOM`.

### 3 · Campaigns

- `Promotion` stores the rule, UTC dates, priority, usage count and revision. Its index is `(active, priority desc, _id, endsAt)`. `PromoUse` has a unique `(promotionId, userId)` index. A checkout consumes one use at placement. Cancellation does not restore that use.
- A compatible campaign wins by priority and stable ID after coupon deductions. Product, category, spend threshold, quantity, buy-get and bundle discounts respect eligibility, stacking and caps. Allocate integer shares across eligible jobs and recalculate their fees. Freeze ID, discount and applicable linked group size on orders. Before consuming stock check all required linked advances, independently of print proof status. Expiry releases unstarted zero-total gifts. Staff must reconcile paid siblings and subsequent cancellations together.
- `/admin/promotions` edits localized content, real artwork, dates, theme, audience, devices, layout, scroll depth and revision-based dismissal. Audience and device settings control presentation. They do not create member-only prices. Preview uses sample tiers. Custom-size selections need a live quote. Ready bundles can be added together. Print bundles require individual customization. The prompt queue defers to active dialogs and excludes transactional and private routes.
- Added `GET /promotions`, `GET /promotions/:id/bundle`, `GET /admin/promotions`, `POST /admin/promotions` and `POST /admin/promotions/preview`. Active selection examines up to 50 campaigns. The staff list shows the latest 100.

### 4 · Verified reviews

- `Review` requires a completed item owned by the author. The job identifies both order and item. Unique `(productId, userId, orderId)` prevents repeat submissions. Added `(productId, status, deletedAt, createdAt desc)`, `(userId, createdAt desc)` and `(status, flaggedCount desc, createdAt desc)`. `ReviewVote` is unique on `(reviewId, userId, kind)`.
- `SiteSettings.autoPublishVerified` controls moderation. Replies, featuring, reports, media, edits and soft deletion update public visibility. Product average, count, five rating bins and revision are recomputed transactionally. Cards and structured data omit empty ratings. The product page includes sorting, pagination and sign-in return. Order fields track review completion, reminder dismissal and snooze. One buyer can step through multiple eligible jobs.
- Added browser `/admin/reviews`, `GET /reviews/product/:id`, `GET /reviews/mine`, `GET /reviews/prompts`, `POST /reviews/prompts/:id`, `POST /reviews/media`, `POST /reviews`, `PATCH /reviews/:id`, `DELETE /reviews/:id`, `POST /reviews/:id/vote`, `GET /admin/reviews` and `PATCH /admin/reviews/:id`.

### 5 · Reporting and staff controls

- `Activity` accepts 14 allowed event names in batches of at most 20. Raw events have a 90-day TTL on `at` and indexes on `(userId, at desc)` and `(at, name)`. The API resolves optional identity. Search collection uses an approved vocabulary, so unfamiliar searches are omitted. `DailyMetric` keeps counts and zero-result counts with a unique `(day, name, key)` index.
- `User` adds a session generation, suspension reason, internal notes, buyer-visible assistance and `(isActive, createdAt desc)`. Staff accounts are protected. Suspension invalidates previous tokens and closes local streams. Profiles show lifetime summaries with the latest 40 jobs, 40 payments, 25 reviews and 50 events. The assistance message can contain a coupon code. It does not enforce a private coupon entitlement.
- `AdminAudit` records intent and outcome with an `at desc` index. Model guards prevent application updates and deletions. Database administrators can still change storage. A failure after the response may leave an intent without its outcome. Monitor audit write failures.
- The lazy `/admin/insights` page includes periods and comparison, sales, funnel, products, stock, search, promotion attribution, fee recovery, accounts and audit. CSS charts avoid another runtime. Added `POST /events/batch`, `GET /admin/analytics`, `GET /admin/users`, `GET /admin/users/:id`, `PATCH /admin/users/:id` and `GET /admin/audit`. Exports guard formula prefixes and support print.
- Reports use IST dates over 1–366 days. Cash flow follows receipt and reversal dates. Gateway cost is estimated. Net excludes the estimated gateway cost and refunds, before merchandise and operating costs. Counts and AOV group item jobs by checkout. Session conversion requires retained browser events. Abandonment and orders per 100 views are indicators. Browser events can be lost. Product detail covers up to 250 recent active products, 500 product sales groups, 2,000 metric groups and 100 recent campaigns. Check full statements before financial decisions.

### 6 · Storefront and developer

- Added a standalone SSR and lazy browser route at `/developer`, linked from the footer. It uses the supplied profile, projects and contacts with optional links blank. It renders without store navigation, footer, floating actions, prompts, profile pictures or storefront API calls.
- Split the admin shell, product customization and new screens. Updated route policy, metadata, SSR injection, keyboard handling, layers, mobile action clearance, price presentation and multilingual sizing. Preserved the existing slider, founder/team selection and real-media fallbacks. Staff tools remain primarily English.

### 7 · Verification and operations

The CI workflow adds commerce tests to the existing Node 22 and disposable MongoDB jobs. The [runbook](../../../DEPLOYMENT_AND_SCALING.md) covers environment values, a staged payment checklist, migration, capacity alerts, scaling and rollback. The scheduled probe workflow was checked without changing its ten-minute schedule.

## Verification record

All results are local. Used Node 22, Chrome/Playwright, fixture APIs and temporary loopback MongoDB replica sets. Browser builds used `AFA_ISOLATED_BUILD=1` and server tests used `ENV_FILE=/dev/null`.

| Check | Result and scope |
| --- | --- |
| OpenSpec and Git | `openspec validate pre-prod-commerce-release --strict` and `git diff --check` passed. |
| API | `cd server && npx tsc --noEmit && npm run build` passed. `npm test` passed 170 tests, zero failures. This includes 838 synthetic identity and CSRF checks across 123 route registrations. |
| Client | `cd client && npx tsc --noEmit && VITE_API_URL=/api npm run build` passed. Explicit checks for `tsconfig.app.json` and `tsconfig.node.json`, ESLint and 68 tests passed, zero failures. |
| API integration | `npm --prefix server run test:commerce` passed. Exercised settings, three cart compositions, replay, stock rollback, promotion preview, last-use race, buyer limits, verified review authorization, duplicate and markup rejection, editing, hiding, deletion, prompts, event validation, receipts, audit and session revocation. Packing a linked gift returned 409 before payment. Expiry released its stock. A qualifying advance allowed packing during artwork review. Campaign attribution counted the pair once. |
| Storage and migration | Five concurrent 20 MiB simulated streams, 256 KiB headers, permissions 0600 and disconnect cleanup passed. The final local API plus harness RSS sample peaked at 188 MiB during storage, with 180–191 MiB across runs. This excludes provider upload, decoding, database process and sustained traffic. Synthetic product dry run left data unchanged, apply updated one, repeat updated zero. |
| Production rendering | `BROWSER_TEST=1 SERVER_PDF=on npm --prefix server run test:journey` passed with local Chrome. Checked the SSR entry, static assets, mobile ordering, staff navigation and receipts. Client `node tests/builtRoutes.mjs` passed 23 named paths plus aliases, stale slugs, misses, navigation, structured data and encoded filters. |
| Browser regression | Client `tests/storefront.mjs`, `tests/staff.mjs` and `tests/staff.mjs --recovery` passed. Included 320 px checks, keyboard and RTL slider controls, payment and submission failures, competing staff edits and admin queues. Sampled CTA contrast was 11.97:1 and menu text ranged from 7.35:1 to 14.63:1. |
| Packaging and probe | `npm run build:vercel` passed with separate test origins and isolated function verification. Both workflow YAML files parsed. `node --test scripts/probe.test.mjs` passed. Docker daemon socket access was denied locally. Container image and GitHub-hosted jobs were not run. |

### Browser matrix

`npm --prefix client run test:commerce` used the production build with a local API fixture.

| Chrome CSS viewport | English | Hindi | Urdu RTL |
| --- | --- | --- | --- |
| 390 × 844 | Pass | Pass | Pass |
| 768 × 1024 | Pass | Pass | Pass |
| 1440 × 844 | Pass | Pass | Pass |

Checked home, catalog, ready product, cart, standalone developer and the three new staff screens. At the sampled settled states there were zero unexpected console or page errors, horizontal overflows, checked floating-control overlaps, open dialogs, locked body scroll states or busy indicators. The profile had the expected title and no storefront chrome, images or API requests on a direct visit. Additional checks covered the offer threshold, Escape, revision changes, excluded routes, navigation cleanup, review steps, snooze, price disclosure, repeated clicks and print layout. A deliberate 503 exercised the wake message and GET retry. The failed cart POST ran once, unlocked and recovered via the saved reference without resending. Expected 503 console messages were excluded during fault injection only.

### Production bundle

Decimal kB from Vite output. The combined script measurement uses the built HTML and level-six gzip per file. Route chunks can import additional shared chunks.

| Asset | Raw | Gzip |
| --- | ---: | ---: |
| Browser entry | 446.47 | 140.91 |
| Entry plus eight module preloads | 532.21 | 172.68 |
| Main stylesheet | 122.33 | 24.23 |
| Custom purchase | 51.20 | 17.39 |
| Cart | 9.07 | 3.99 |
| Developer JS | 2.18 | 0.98 |
| Developer CSS | 1.79 | 0.76 |
| Admin layout | 7.31 | 2.50 |
| Admin catalog | 62.36 | 17.64 |
| Admin settings | 30.64 | 9.01 |
| Admin orders | 24.53 | 7.42 |
| Insights | 9.03 | 3.60 |
| Promotions | 6.36 | 2.48 |
| Moderation | 2.19 | 1.08 |
| Node SSR entry | 302.84 | 81.67 |
| Vercel function handler | 1,988.64 | 440.17 |

The staff screens, profile and cart are separate from the initial script and preload list. Node and Vercel entries execute server-side. No comparable pre-change baseline, hosted transfer, LCP, CLS or field Core Web Vitals were measured.

### Open checks

- **1.2** · Measure sustained RSS with real uploads, PDF parsing, checkout, reports, workers and restarts. Check query plans on realistic data, disk use, shutdown and warm latency. Verify the under-300 MiB steady-state target on the intended host.
- **1.4** · The access matrix verifies registration guards. It does not simulate every authorized request, lost response, stale session, provider callback, navigation or interleaving. Rehearse Google cookie policies, delayed Razorpay callbacks, private Cloudinary access, mail interruption, partial refunds, linked cancellations, mixed payments, worker failover and streams. Test real phones, assistive technology and shop-supplied media and fonts. The local passes cannot establish zero defects or universal accessibility.

## Handoff checklist

1. Keep sales closed. Follow [host and environment setup](../../../DEPLOYMENT_AND_SCALING.md#1-choose-the-hosts). Use a commercial hosting plan and confirm SSR, HTTPS origins, secure cookies, OAuth callback, credentials, staff roles, database access and readiness.
2. Back up and restore to a separate replica set. Check the target and rehearse on that copy first. Stop on unexpected counts. Approve the write independently and pause checkout before launch migration. Run these in the one-off server shell.

```sh
cd server
npm ci --include=dev
npm run build
node dist/migrations/commerce.js
# After target and count approval only
node dist/migrations/commerce.js --apply
node dist/migrations/commerce.js
```

3. Check the second dry run for zero changes and verify additive indexes. Upload approved category and product photographs, set SKU and inventory, verify sample proofs, dispatch dates, compare-price evidence, copy in all languages and contact information. Leave optional developer LinkedIn, X and portfolio destinations blank until verified.
4. Keep fees disabled until welcome, contracted or standard Razorpay rates, GST, refunds and disclosure are confirmed. Check moderation, privacy and campaign policy. Exercise test-mode signatures, retries, capture and refund before authorized live verification. Use the [payment steps](../../../DEPLOYMENT_AND_SCALING.md#4-payment-and-production-cutover).
5. Complete the open checks, container/CI validation and staging review. Record rollback revisions. Deploy compatible API first, then web, smoke-test and reconcile before opening sales. The runbook includes alert thresholds and rollback instructions.

### Future Git steps for the release owner

These commands were **not executed**. From the repository root, compare `git status` and the manifest before staging. The commands below assume exactly the reviewed files with no unrelated edits or secrets. Stop on any discrepancy.

```sh
git branch --show-current
git status --short --untracked-files=all
git diff --check
# Only on feat/pre-prod-commerce-release after manifest review
sed -n 's/^- [AM] `\([^`]*\)`$/\1/p' openspec/changes/pre-prod-commerce-release/RELEASE_REPORT.md | git add --pathspec-from-file=-
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Prepare mixed commerce, verified reviews and operations for pre-production"
```

Only the release owner should run the following local merge after launch checks, review and approval. Use a clean tree. If the target has advanced, revalidate the integrated result before release. No push command is included.

```sh
git switch main
git merge --no-ff --no-commit feat/pre-prod-commerce-release
git diff --cached --check
openspec validate pre-prod-commerce-release --strict
# Repeat the runbook verification suite on the merged tree.
# Use git merge --abort if verification fails.
git commit -m "Merge verified pre-production commerce release"
```

## File manifest

Each path appears once under its primary phase. Shared files also support later phases. `A` denotes a new file and `M` a modified tracked file. Total of 141 files, 92 modified and 49 new.

### 0 · Audit and contracts

- A `openspec/changes/pre-prod-commerce-release/.openspec.yaml`
- A `openspec/changes/pre-prod-commerce-release/RELEASE_REPORT.md`
- A `openspec/changes/pre-prod-commerce-release/design.md`
- A `openspec/changes/pre-prod-commerce-release/proposal.md`
- A `openspec/changes/pre-prod-commerce-release/specs/business-insights/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/campaign-offers/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/cart-fulfillment/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/commerce-pricing/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/purchase-reviews/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/service-readiness/spec.md`
- A `openspec/changes/pre-prod-commerce-release/specs/storefront-navigation/spec.md`
- A `openspec/changes/pre-prod-commerce-release/tasks.md`

### 1 · Request safety and hosting

- M `client/src/components/ui/Modal.tsx`
- M `client/src/components/ui/useDialog.ts`
- M `client/src/lib/axios.ts`
- M `client/src/lib/requestPolicy.ts`
- M `client/src/main.tsx`
- M `client/src/store/useAuthStore.ts`
- M `server/package-lock.json`
- M `server/package.json`
- M `server/src/auth/authService.ts`
- M `server/src/config/cloudinary.ts`
- M `server/src/config/db.ts`
- M `server/src/config/environment.ts`
- M `server/src/controllers/authController.ts`
- M `server/src/controllers/customerController.ts`
- M `server/src/controllers/recoveryController.ts`
- M `server/src/middlewares/apiInputs.ts`
- M `server/src/middlewares/authMiddleware.ts`
- M `server/src/middlewares/capacity.ts`
- M `server/src/middlewares/errorHandler.ts`
- M `server/src/middlewares/health.ts`
- M `server/src/middlewares/requestDiagnostics.ts`
- M `server/src/server.ts`
- M `server/src/services/assetLifecycle.ts`
- A `server/src/services/catalogCache.ts`
- M `server/src/services/diagnostics.ts`
- M `server/src/services/orderStream.ts`
- M `server/src/services/printArtworkValidation.ts`
- M `server/src/services/privateAssets.ts`
- A `server/src/services/spool.ts`
- M `server/src/services/workerControl.ts`

### 2 · Products, fees, fulfillment and cart

- M `client/src/components/PaymentSummary.tsx`
- A `client/src/components/admin/CommerceFields.tsx`
- M `client/src/components/admin/PrintManagement.tsx`
- M `client/src/components/catalog/ProductCard.tsx`
- M `client/src/components/checkout/Options.tsx`
- A `client/src/components/checkout/PriceDetails.tsx`
- A `client/src/components/checkout/Ready.tsx`
- A `client/src/lib/cart.ts`
- M `client/src/lib/labels.ts`
- M `client/src/lib/orderMessages.js`
- M `client/src/lib/payment.ts`
- M `client/src/lib/workQueues.ts`
- A `client/src/pages/Cart.tsx`
- M `client/src/pages/Catalog.tsx`
- M `client/src/pages/CustomerOrderDetail.tsx`
- M `client/src/pages/CustomerOrders.tsx`
- M `client/src/pages/Enquiry.tsx`
- M `client/src/pages/admin/AdminCatalog.tsx`
- M `client/src/pages/admin/AdminOrders.tsx`
- M `client/src/pages/admin/AdminSettings.tsx`
- M `server/src/controllers/adminCatalogController.ts`
- M `server/src/controllers/catalogController.ts`
- M `server/src/controllers/enquiryController.ts`
- M `server/src/controllers/orderController.ts`
- M `server/src/controllers/orderPaymentController.ts`
- M `server/src/controllers/paymentController.ts`
- A `server/src/migrations/commerce.ts`
- M `server/src/models/Enquiry.ts`
- M `server/src/models/Order.ts`
- M `server/src/models/Payment.ts`
- M `server/src/models/Product.ts`
- M `server/src/models/SiteSettings.ts`
- A `server/src/routes/cart.ts`
- M `server/src/services/catalogAdminContract.ts`
- M `server/src/services/communications.ts`
- M `server/src/services/couponRedemption.ts`
- A `server/src/services/fees.ts`
- M `server/src/services/idempotency.ts`
- M `server/src/services/orderPricing.ts`
- M `server/src/services/orderTransitions.ts`
- M `server/src/services/orderViews.ts`
- M `server/src/services/records.ts`
- M `server/src/services/refunds.ts`
- M `server/src/services/stockReservations.ts`
- M `server/src/services/updates.ts`
- M `shared/print.d.ts`

### 3 · Campaigns

- A `client/src/components/Offers.tsx`
- A `client/src/lib/promotions.ts`
- A `client/src/lib/promptQueue.ts`
- A `client/src/pages/admin/Promotions.tsx`
- A `server/src/routes/commerce.ts`
- A `server/src/services/promotions.ts`

### 4 · Verified reviews

- A `client/src/components/Reviews.tsx`
- A `client/src/pages/admin/Moderation.tsx`
- A `server/src/models/Review.ts`
- A `server/src/routes/reviews.ts`

### 5 · Reporting and staff controls

- A `client/src/lib/activity.ts`
- A `client/src/lib/report.d.ts`
- A `client/src/lib/report.js`
- A `client/src/pages/admin/Insights.tsx`
- A `server/src/models/Activity.ts`
- M `server/src/models/User.ts`
- A `server/src/routes/insights.ts`
- A `server/src/services/activity.ts`
- A `server/src/services/report.ts`
- A `shared/demand.d.mts`
- A `shared/demand.mjs`

### 6 · Storefront and developer

- M `client/renderer.mjs`
- M `client/src/App.tsx`
- M `client/src/components/layout/AdminLayout.tsx`
- M `client/src/components/layout/MainLayout.tsx`
- M `client/src/components/layout/Navbar.tsx`
- M `client/src/components/layout/StudioNavigation.tsx`
- M `client/src/entry-server.tsx`
- M `client/src/index.css`
- M `client/src/lib/pageHead.d.ts`
- M `client/src/lib/pageHead.js`
- M `client/src/lib/routePolicy.js`
- A `client/src/pages/Developer.css`
- A `client/src/pages/Developer.tsx`
- M `client/vite.config.ts`
- M `shared/returnPath.mjs`

### 7 · Verification and operations

- M `.github/workflows/deploy.yml`
- A `DEPLOYMENT_AND_SCALING.md`
- M `client/package.json`
- A `client/src/lib/report.test.js`
- M `client/src/lib/ssrDocument.test.js`
- M `client/tests/builtRoutes.mjs`
- A `client/tests/commerce.mjs`
- M `client/tests/staff.mjs`
- M `client/tests/storefront.mjs`
- M `server/src/controllers/financialViews.test.ts`
- M `server/src/controllers/submission.test.ts`
- M `server/src/middlewares/apiInputs.test.ts`
- M `server/src/middlewares/requestDiagnostics.test.ts`
- M `server/src/services/assetLifecycle.test.ts`
- M `server/src/services/catalogReadContract.test.ts`
- A `server/src/services/commerce.test.ts`
- A `server/tests/commerce.cjs`
