# Design

## Context

See [the proposal](proposal.md) for priorities and [tasks](tasks.md) for release order. The evidence register below is indexed by the same IDs as the ten capability deltas. It describes the baseline at `1b6433b63bb6caed0a6a6fa30eaab4fbc125638e` on 27 December 2026. Paths are repository relative, line ranges are inclusive. Multiple observations with one remedy are counted once. H01–H16 retain the supplied order, including requested copy and polish.

**Evidence boundary.** This is a static end-to-end review with selected in-memory checks. An inventory scanned 205 source, style, test, script and workflow files for references and maintenance markers. Routes, consumers, writes, projections, jobs and deployment paths were traced in source. Model-dependent examples are fixtures for reproduction. No customer records, live CMS values, provider accounts, production logs or rendered browser sessions were inspected. No database, migrations, upload, payment, email, build or deployment was run. Production incidence, actual image identity, authenticated browser behavior, viewport collisions and assistive-technology results remain unverified.

**Read-only checks.** Local Node 22.22.1 and installed compilers. No TypeScript or lint diagnostics in the selected checks. These results describe the baseline only.

| Check | Result and limit |
| --- | --- |
| Client TypeScript | Application and Node projects separately with `tsc -p tsconfig.app.json --noEmit --incremental false` and `tsc -p tsconfig.node.json --noEmit --incremental false`. Both passed. |
| Server TypeScript and client lint | Server `tsc --noEmit` and client `eslint . --no-cache` passed. No server lint script listed. |
| Client unit tests | 18 passed across access, orderDraft, catalogPresentation, ssrDocument, whatsapp, FormSchemaRenderer and pricingSlabs using the Node test runner. Vite-backed productRendering and DirectionalInput excluded to avoid writes. |
| Server unit tests | 69 passed across 19 files under auth, config, controllers, middlewares, models and services. Each ran separately with in-memory TypeScript transpilation and isolated test values. This differs from the packaged runner. Migration tests and database-backed journey scripts were excluded. |
| Focused probes | In memory, the shipping example in M01 produced 8 paise, the C03 gap parsed then failed at quantity 10, the C04 larger-sheet fixture failed pricing and A03 rejected both state checks after the earlier callback ran first. H20 uses computed static color contrast. These probes used no production inputs. |

### Browser routes, navigation and interface coverage

The route table is in `client/src/App.tsx:159-225`, static paths in `client/src/lib/shopPages.ts:3,10,25,38,49` and SSR routes in `client/server.mjs:32-57,73-170`. The table groups link, navigation, redirect and form destinations by consumer. It includes the 23 named paths and the catch-all. No sitemap producer or dedicated sitemap link was found in the tracked runtime. A missing sitemap feature is outside scope.

| Path or entry | Producers, receivers and audit disposition |
| --- | --- |
| `/` | MainLayout, Navbar, StudioNavigation, StudioMark, Home, ProductCard, ProductImage and PrintIllustration. Hero, categories, search, recent and featured cards, offer, ordering guide, studio and footer are covered by H01–H18, H20–H21 and N07. Test zero, slow and failed content separately. |
| `/catalog` | Home, nav and card returns. Browser `category` is a slug, `q` becomes API `search`, sort is `name_asc`, `name_desc` or `newest`. Preserve `intent=custom` for the appropriate design policy. C05–C08 cover canonical, cursor and history behavior. |
| `/offers`, `/gallery`, unknown path | Bare aliases redirect to catalog. A path segment such as `/gallery/:slug` is different. React has a wildcard. Product misses have explicit SSR behavior. RouteErrorBoundary and NotFound cover rendering failures and misses respectively. See C05–C06 and I07. |
| `/products/:slug`, `/enquiry` | ProductDetail delegates to the Enquiry journey. The four-step review is the cart equivalent. The fallback accepts `productId`, reorder `quantity` and custom intent. Check ID-to-slug resolution, encoded links, draft, Google return, upload and checkout. On success the client replaces the location with `/account/orders/:id` (`client/src/pages/Enquiry.tsx:62-112,339-389`). See C03–C06, O01–O07, H19 and F01–F03. |
| `/about`, `/privacy`, `/terms`, `/shipping`, `/refunds` | ShopInformation, footer and checkout policy links. About reuses StudioTeam. Keep approved fallback text and correct page metadata, loading and retry. H10, H16, H18, I07. |
| `/account/profile`, `/account/orders`, `/account/orders/:id` | Profile, addresses, opt-out, history, detail, proof URLs and decisions, replacement, cancellation, payment, receipt and reorder. Preserve the requested account path through auth. A04–A05, M01–M08, O06, O08, H19, N02–N03, R02–R03. |
| `/track/:trackingToken` | TrackOrder uses the enquiry tracking endpoint for both kinds of job. Modern private proof access goes through the owner account. Legacy approval and payment use the tracking capability. W02, M03, M06–M09, N01–N02, R02. |
| `/admin/login`, `/admin` | AdminLayout, Login, AccessDenied, Dashboard, workQueues and recovery actions. Trace authorized, forbidden and failed callbacks, state groups, latest orders, stock, capture and mail incidents. A02–A05, M03, M05, W01, W07, N05–N06. |
| `/admin/catalog` | Dashboard links use `add=1` with the products default. Categories also accept `tab=categories&add=1`. The print and template editors consume `product=<id>`, distinct from public `productId`. See `client/src/pages/admin/AdminCatalog.tsx:62-68,439-468,565,855` and `client/src/components/admin/PrintManagement.tsx:73-77,271-309,361`. |
| `/admin/orders` | Search `q`, comma-separated `state`, `payment` and `page` feed a 24-row ordered queue. Review action dialog, PrintJobSheet, private downloads, ContactActions, ExportPanel, dates, offline receipts, refund, dispatch, delivery and completion. See M02–M05, N01, W01, R01–R04. |
| `/admin/customers`, `/admin/customers/:id` | AdminCustomers and AdminCustomerProfile handle metrics, month, search, history and totals. Test empty, very long and stale lists. M05, R01, W07–W08. |
| `/admin/enquiry/:id` | EnquiryDetail receives legacy mail links. Test return to the same filter, structured submitted content, reference access and proof versioning. W01–W02, W12. |
| `/admin/settings` | AdminSettings contains shop identity, staff, content, policies, artwork, delivery, advance, promotions, coupons, campaign and retry controls. See W03, W07, W09–W10, H10, H18 and N04–N06. |
| Outbound actions | `server/src/services/mail.ts:40-83` constructs staff enquiry, filtered queue, tracking, order, proof and receipt links. `server/src/services/communications.ts:85-109` targets notifications. Keep internal, signed API, external carrier, tel, mailto and wa.me destinations separate. See A04, N01–N03, N07–N08, R02–R03. |
| New tabs and file handoff | `client/src/components/ArtworkPreview.tsx:103-133` requests a fresh signed URL and checks HTTPS before replacing the new tab. Check the separate admin opener in `client/src/pages/admin/AdminOrders.tsx:91-108`, PDF downloads and blocked pop-ups. Checkout policy links use a separate tab (`client/src/pages/Enquiry.tsx:887-902`). The external footer credit in `client/src/components/layout/MainLayout.tsx:85-91` was inspected statically. External availability was not probed. |

The five catalog tabs share data but have different mutation boundaries. **Products** includes create, edit, gallery, hide/show and pricing through PricingSlabEditor. **Categories** includes cover, visibility, default policy and form definitions. **Print** includes policy, specifications, dimensions, inheritance, localized fields and rates through PrintManagement and VariantEditor. **Templates** pairs public preview with private versioned file and fields. **Stock** handles quantity deltas, reasons, availability and history. Verify product selections across tab changes, hide confirmation, image constraints, inline errors, duplicate actions, stale edits and failed network responses. See C01–C04, C08, W03–W11 and F02–F03. Samples have CRUD endpoints, with no independent routed sample editor. Bulk surfaces include exports and campaigns. No general bulk delete control was found.

Shared controls reviewed include Options, SizePicker, PrintBrief, FormSchemaRenderer, CheckoutCoupons, ArtworkPreview and PaymentSummary. Include reusable input, label, button, textarea, select, badge, card, tabs, DirectionalInput and modal primitives in regression checks where mounted. Native dialogs are opened in `client/src/pages/admin/AdminOrders.tsx:305-315` and `client/src/components/admin/PrintJobSheet.tsx:67-78,109-136`. Test accessible names, Escape, cancellation, double submit, background inertness and focus return on the actual dialogs. Check header, notification panel, sticky controls, dropdowns, errors, toasts where present, bottom dock and chat together. A generic modal implementation alone cannot establish page behavior.

### Express route and authorization map

Mounts are in `server/src/server.ts:76-145`. Paths below are relative to `/api/v1` unless absolute. Each source under `server/src/routes/` is expanded by mount. Counts are registrations, including both health endpoints and one multi-method unsubscribe handler. Implicit HEAD and OPTIONS are excluded. **User** means an active authenticated user, **staff** means current admin authorization. Cookie-authenticated mutations require the signed double-submit header and cookie unless specified. A token route uses possession of its own scoped capability. It does not inherit the privileges of a signed-in browser.

| Source | Count | Operations and present boundary |
| --- | ---: | --- |
| `authRoutes.ts:68-81` | 5 | GET `/auth/me` user. GET `/auth/google`, `/auth/google/callback`, `/auth/google/failure` public handoff with callback state validation. POST `/auth/logout` currently unguarded (A02). |
| `catalogRoutes.ts:6-12` | 7 | Public GET `/catalog/{categories,recent,products,products/:slug,products/:slug/templates,samples,offers}`. Keep output public-only. |
| `customerRoutes.ts:4`, `notificationRoutes.ts:4` | 4 | User GET `/customers/me`, POST `/customers/me/addresses`, GET `/notifications`, PATCH `/notifications/:id/read`. Scope to user or recipient. |
| `enquiryRoutes.ts:17-25` | 7 | Public POST `/enquiries/calculate-price`. User POST `/enquiries`. Token GET `/enquiries/track/:trackingToken` and PATCH its `/approve`. Staff GET `/enquiries/admin`, GET its `/:id` and PATCH its `/:id/proof`. |
| `orderRoutes.ts:17-28` | 12 | Public POST `/orders/estimate`. User POST `/orders`, GET `/orders/events` and `/orders/me`. Under `/orders/:id` owner GET detail, POST `payments`, `cancel`, `artwork`, PATCH `proofs/:proofId/decision`. User GET `proofs`, `proofs/:proofId/url`, `attachments/:index/url` with owner or staff read scope. Stream emits scoped update hints. |
| `paymentRoutes.ts:8-10`, `server/src/server.ts:85-87` | 3 | POST `/payments/create-order` legacy token. POST `/payments/verify` legacy token or user plus CSRF, then matching parent and payment proof. POST `/payments/webhook` provider signature over the raw body. |
| `adminCatalogRoutes.ts:19-40` | 31 | Staff throughout `/admin`. Five roots `catalog/categories`, `catalog/products`, `catalog/samples`, `catalog/templates`, `coupons` each have GET list, POST create and GET, PUT, DELETE by ID (soft deactivation). POST `catalog/uploads`, `catalog/templates/upload`, GET `inventory` including history, POST `inventory/adjustments`, GET and PUT `site-settings`. |
| `adminOrderRoutes.ts:15-26` | 11 | Staff under `/admin/orders`. GET list, `operations`, `:id/template/url`, `:id/attachments/:index/url`, `:id/proofs/:proofId/url`. POST `:id/{recover,proofs,payments/offline,dispatch,complete}`. PATCH `:id/state`. The recovery ID type depends on the action. |
| `adminCustomerRoutes.ts:4` | 3 | Staff GET `/admin/metrics`, `/admin/customers`, `/admin/customers/:id`. |
| `mail.ts:51-137` | 6 | User GET `/mail/preference`. Signed `/mail/unsubscribe/:token` GET confirmation, POST withdrawal, other methods rejected. Staff GET `/mail/status`, POST `/mail/retry/:id`, `/mail/campaigns`, `/mail/campaigns/:id/send`. |
| `records.ts:34-178` | 4 | Token GET `/records/receipt/:token` (HTML or PDF, local request budget). Staff POST `/records/:id/renew`, PATCH `/records/:id/dates`, GET `/records/export` (PDF, print or CSV, up to 500 records). |
| `server/src/server.ts:131-142` | 2 | Public GET `/api/health` for process liveness and `/api/v1/health` for Mongo readiness. |
| **Total** | **95** | Test public, signed, owner, different owner, staff, disabled user and removed role as applicable. |

`server/src/middlewares/authMiddleware.ts:18-79` reloads identity and allowlist role, checks active status and verifies the cookie/header pair against the user. The broad staff router runs before the more specific admin mounts. Keep a staff guard when reorganizing these routers. `server/src/server.ts:52-58` defaults non-catalog responses to private, no-store. Preserve this on errors, file URLs, event streams and exports. `server/src/routes/records.ts:14-24` adds receipt protections. Check shared caches never mix cookies, credentials, query pages or privately signed responses. The guard map alone does not prove cross-account isolation.

### Persistence and contract map

Files in the first column are model stems under `server/src/models/`. Exercise both the stored representation and each caller's serialized response.

| Schemas and other stores | Source of truth and checks |
| --- | --- |
| User, AdminAllowlist, Customer, Mongo `oauth_sessions` | Verified Google subject, current authorization, linked user, separate order contact snapshot, addresses and consent. Test changed phone/email and removed access (A01–A06, O06, O08, N01, N04). |
| Category, Product, DesignSample, DesignTemplate | `server/src/services/catalogAdminContract.ts` parses writes, `server/src/controllers/adminCatalogController.ts` transforms patches. Compare model defaults and mixed fields with `server/src/services/catalogReadContract.ts`, `server/src/controllers/catalogController.ts`, `shared/print.d.ts`, `client/src/lib/catalog.ts` and catalogPresentation. C01–C08, W04–W06. |
| SiteSettings, Settings, Coupon, Offer | Modern shop singleton and promotions coexist with historical settings and offers. Check partial update, clearing, cap, display, eligibility, redemption count and immutable historical pricing. M01, M09, O02, W03, W09. |
| InventoryItem, InventoryAdjustment, StockReservation | On-hand less reserved, per-key record, conditional update and adjustment replay. Trace `server/src/controllers/adminCatalogController.ts:247-346` and `server/src/services/stockReservations.ts:20-168`. W08, W11, O01–O02, M02. |
| Order, Enquiry, Proof | Order and legacy state vocabularies differ. Snapshots of product, price, contact, design, dates and form outlive later edits. Owner, role, current proof and version guard each transition. W01–W02, O03–O07, F01–F02, R02–R03. |
| Payment, GatewayEvent, `record_exports` | Receipts, attempts, review incidents and reversals need distinct identifiers. Audit exports in `server/src/routes/records.ts:152-178`. M01–M09, R01, R04. |
| Notification, EmailJob, Campaign, MailSuppression | Last two defined in `server/src/routes/mail.ts:15-45`. Distinguish transaction messages from consent-based campaigns. Keep retries idempotent and suppression effective at dispatch (N02–N06). |

## Goals / Non-Goals

**Goals** — One authoritative balance for each obligation, one recoverable effect per intentional action, protected records, predictable return paths, lossless staff edits and a verified route from each homepage request to acceptance.

**Non-goals** — Automatic disbursement, retroactive repricing or rewriting snapshots, deleting historical files, assuming an owner founded the business, silently translating legal text, adopting a new storefront framework or forcing a hosting migration. The review proposes policy choices below for approval. It carries out none of them.

## Decisions

### 1. Separate a payment attempt from order eligibility

Keep server recomputation in `server/src/services/orderPricing.ts:48-164`. Require a current review of identity, quantity, variant, stock key, fulfillment, promotion and resulting money before commit. A displayed amount alone cannot detect a changed size at equal price. The revision must cover billable choices and effective form constraints. Harmless edits such as a cover change must leave an equivalent reviewed order usable. Return a typed 409 with the fresh comparison and compatible answers.

- Convert legacy decimals at the boundary. Use checked scaled integers for percentages, then round once. Proposed courier formula is `ceil(grams × quantity × ratePaisePerKg / 1000)`, with wide intermediate arithmetic. Clamp flat or weight charges to the configured bounds, exempt pickup and distinguish zero from omitted. Apply coupon limits before calculating the advance. Keep historic amounts immutable.
- `server/src/services/variants.ts:4-80` uses hundredths of an inch, a factor of 12 for feet and wide integer area arithmetic with denominator 1,440,000. Retain per-unit half-up area pricing and reject nonrepresentable positive rates. A 12 × 12 inch print must equal 1 × 1 ft. For sheets filter compatible material, orientation and admissible tier before selecting. Keep the billed stock key even with shared rates. `server/src/services/catalogAdminContract.ts:144-164` already requires a direct source with the same dimensions and unit. Enforce the same invariant on merged updates and reads of older records. Preserve intentional minima and finite maxima.
- Create a stable reference before each intentional submission or counter action. Persist just the opaque identifier and expiry in the client. Resolve pending results against the authenticated owner, purpose, canonical body and ordered file identities before issuing a replacement. A timeout is not evidence of failure. Never store identity documents, contact details, artwork bytes or bearer links in a resumable draft. Reject an incompatible replay.
- Keep the transaction around stock, coupon, customer and order effects. `server/src/controllers/orderController.ts:499-531` already rechecks eligibility and conditionally increments redemption count. `server/src/services/stockReservations.ts:20-58` conditionally reserves available units. Model an independent unpaid deadline for orders with a positive advance, initially the same 30 minutes as the stock hold. A worker may release a sale once while retaining a separate unresolved payment claim. Count paid and zero-advance jobs separately. Do not automatically reopen expired production.
- Preserve `settleRazorpayWebhook` before JSON parsing and its signature check (`server/src/server.ts:84-87`, `server/src/controllers/orderPaymentController.ts:209-246`). Retain checkout ownership, stored provider order, signature, INR, amount and capture checks at lines 385–445. Verification, webhook and `reconcilePending` must share parent serialization, unique receipt identity and one financial effect independently of event order. A failed attempt cannot reverse a later capture. An additional capture gets a review record. See [Razorpay webhook validation and replay guidance](https://razorpay.com/docs/webhooks/validate-test/).
- Use confirmed reversal records keyed by provider refund ID with a link to the receipt. Recheck provider evidence independently before posting. Treat partial or unexpected refunds as incidents pending a staff business decision, preserve existing authorized cancellation gates and account for net paid separately from collectible debt. A review-only refund has no effect on credited receipts. Reconcile both record kinds and expose the timeline. See [Razorpay refund event payloads](https://razorpay.com/docs/webhooks/refunds).

### 2. Identify the failing auth request before changing cookies

Configuration enters through `server/src/config/env.ts:1-6` and `server/src/config/environment.ts:7-20,38-61`. The inspected non-secret development values in `client/.env:1` and `server/.env:2-4,22` use HTTP localhost, web port 5173, API port 5000, `VITE_API_URL=http://localhost:5000/api` and `GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/callback`. Local Docker may instead serve 4173. Match the browser origin, configured client, registered Google URI and the entire cookie round trip for the chosen profile. These files do not establish the effective environment of a running process.

1. `client/src/lib/auth.ts:1-6` builds an allowlisted top-level Google URL. `server/src/routes/authRoutes.ts:20-49,68-81` saves state before redirect and consumes it on the callback. `server/src/server.ts:33-38,76-115` enables credentialed CORS for the configured origin, stores the transient session in Mongo `oauth_sessions` and sends HTTP-only `al-falah.oauth` at path / for ten minutes. Development uses Lax without Secure. Production sets Secure, SameSite=None, proxy support and trust proxy 1. Verify the real hop count and forwarded HTTPS scheme at the edge.
2. `server/src/auth/passport.ts:14-75` checks verified identity, subject and allowlist. Passport initialization with callback `session: false` is intentional. The transient session carries state. A Passport login session would introduce a second authority for identity. `server/src/controllers/authController.ts:21-66` destroys the transient session, issues `jwt` and `al-falah.csrf`, redirects and supplies or refreshes CSRF on `/me`. See `server/src/auth/cookies.ts:4-49` and `server/src/auth/authService.ts:32-78` for seven-day application cookies and JWT. `client/src/lib/axios.ts:3-53` sends credentials and adds the CSRF header to unsafe methods.
3. The concrete two-start failure is A03. The single stored state gets overwritten, and checking the older callback deletes the remaining state before the comparison. Use a bounded, expiring per-attempt record bound to a browser nonce and atomic single consumption. Isolate simultaneous first visits, failures and successful cleanup. Allow only parsed local routes and typed parameters, then recheck the authenticated role. Do not store arbitrary absolute return URLs.
4. HTTP localhost on different ports is cross-origin but same-site when the host and scheme agree. Do not mix localhost and 127.0.0.1 for an attempt. For production prefer a same-site proxy like `nginx.conf:34-53`. For split hosts distinguish public API URL, client origin, OAuth callback and internal SSR upstream. A Vercel SPA fallback cannot serve API requests. SameSite=None and Secure alone cannot guarantee third-party cookie availability. Test browser restrictions explicitly using [MDN's third-party cookie guidance](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies).

| Observed request in a future trace | Interpretation and verification |
| --- | --- |
| First `GET /api/v1/auth/me` returns 401 | Guest bootstrap is expected without a valid JWT. Missing or expired claims and inactive or missing users all reach `authMiddleware.ts:18-24`. Confirm whether it precedes login. |
| Google callback returns 401 | Explicit state failure at `authRoutes.ts:31-47`. Check cookie presence, host continuity, ten-minute age, Mongo session continuity, parallel attempts and replay. The two-tab state loss was reproduced in memory. |
| Callback redirects successfully then `/me` returns 401 | Confirm the application cookie was set on the correct API host, sent on the credentialed request, accepted with the same signing settings and bound to an active record. Check browser blocked-cookie reasons. |
| 403, 503, browser CORS failure or HTML response | Distinguish role or CSRF denial from unconfigured OAuth, blocked origin, or an SPA rewrite. Partial credential groups can fail configuration at startup. Record status and cookie attributes only. |

No failing live request or trace was supplied. Assigning a single root cause to an unspecified development 401 would exceed the evidence. Record safe route identifiers, never raw callback URLs, tokens or addresses, in accordance with [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

### 3. Version contracts at their true boundary

Resource concurrency and form compatibility are separate. Require an expected record version for staff writes and condition every mutation, including deactivation, on that version. Increment atomically. Omitted properties retain prior values. Explicit nullable fields clear only where declared. Validate the complete merged record. Return field errors with a stable path and a sanitized current version on conflict. A blanket refresh alone discards drafts. Offer reload, diff and deliberate reapplication. Keep a separate revision for ordered effective questions, including inheritance. Preserve immutable snapshots.

| Field | Proposed write and read behavior |
| --- | --- |
| Category `imageUrl`, product `gallery` and `imageUrl` | Preserve working category blank clearing. Use an explicit ordered product gallery replacement and derive the cover or remove it when empty. Do not send a blank product URL. |
| `maximumDeliveryChargePaise`, `shippingWeightGrams` | Retain null-to-clear for the ceiling and zero when numerically valid. Add explicit nullable weight clearing. Weight-based courier requires positive grams. Reject a minimum above a ceiling. |
| `formSchema`, `formSchemaVersion` | Null product override inherits, an intentional empty array remains distinct. Server compares canonical fields, IDs, constraints, order, options and labels once per commit. Plain labels remain readable. Category-only media changes do not bump the effective revision. |
| Coupon values, templates, inventory | Convert the correct discount unit once, clear incompatible caps, retain counts, and validate active dates in India time. Template versions are append-only. Inventory changes preserve held quantity and issue a stable adjustment reference. |

Use common query keys for list, detail, storefront, quote, queue, payment, operations, customers and alerts. Invalidate the dependency set on commit, scope by user, cancel obsolete work and paginate by sort key plus ID. Keep cache changes independent of mounted views. Invalidate private data on role change, expiry and logout. Validate IDs, scalar query shapes, enums, pagination and lengths before querying. Reject unexpected editable keys. Scope queries by actor before projection. Return generic inaccessible-resource responses and typed validation, conflict or backoff errors. Limit work before multipart buffering and expensive provider operations.

### 4. Keep production gates and asset lifetimes explicit

`server/src/services/orderTransitions.ts:6-45` separates customer, system and staff transitions. The modern path is pending advance where applicable → artwork review or correction → design → proof shared → revision and new proof or approval → printing → quality check → pickup or courier → completion. Respect cancellation windows, refund pending and terminal states. Keep `lockOrder` and history in the transaction. Preserve latest-pending-proof and owner checks in `server/src/controllers/proofController.ts:80-125`, consume reserved stock only at printing and require payment and appropriate handoff for completion (`server/src/controllers/orderController.ts:810-956`). Legacy proof labels differ. Store a revision and customer note explicitly, check the exact reviewed proof and block approval of superseded versions.

`server/src/config/cloudinary.ts:12-32` permits one public JPEG, PNG or WebP up to 10 MiB. Private references can include PDF and up to five files of 20 MiB each on array routes. Single-file routes retain their tighter count. Preserve content inspection and decoder checks in `server/src/services/privateAssets.ts:25-75` and `server/src/services/printArtworkValidation.ts`. Keep public previews distinct from authenticated private raw PDFs and images. Enforce owner or staff access before issuing 300-second signed links (`server/src/controllers/orderController.ts:963-995`, `server/src/controllers/enquiryController.ts:10-22`). Never trust a browser MIME declaration alone. Issue a staging identity before transfer. Link committed references transactionally and retry cleanup only for expired, unclaimed, unreferenced assets. Synchronous cleanup alone misses abandoned forms and process exits.

### 5. Treat worker interruption as a normal operating case

`server/src/server.ts:149-218` schedules these passes with local overlap flags. Mongo claims and parent locks must also withstand two processes. Keep the durable outbox generated from order saves (`server/src/models/Order.ts:399-415`, `server/src/services/updates.ts`). Make each recipient and business event idempotent. A successful provider send followed by a lost acknowledgement requires operator evidence before another send.

| Current loop | Present behavior | Proposed recovery |
| --- | --- | --- |
| `publishMilestones` every 5 s | Processes order updates and notifications. | Isolate each stream and event. Retain progress per recipient and quarantine persistent failures. |
| `deliverPendingEmails` every 30 s | Up to 20 candidates, five-minute lock, fewer than six attempts and excludes uncertain jobs (`server/src/services/communications.ts:123-174`). | Persist dispatch intent, renew or fence the claim, and distinguish rejected from outcome unknown for SMTP and Brevo. |
| `dispatchCampaign` every 15 s with Brevo key | Consent, suppression, send and status in `server/src/routes/mail.ts:68-78,119-214`. | Freeze approved content and audience, recheck eligibility, reconcile an interrupted send before repeating. |
| `reconcilePending` every 15 s with provider key | Claims up to 12 pending rows, scheduling another check in a minute. | Track attempts and last reason, include legacy and uncertain claims, bounded backoff and manual review with identity retained. |
| `releaseExpiredStockReservations` every 30 s | Scans due held rows, serializes release and uses retry backoff. | Include the independent order deadline, keep payment evidence and deduplicate concurrent release. |
| Order stream | `server/src/services/orderStream.ts:5-61` uses a change stream, 20-second heartbeat, five-minute renewal and owner/admin filtering. | Close the cursor and streams on drain. Reconnect, refetch and fall back to bounded polling. |

On shutdown stop readiness, claims and timers, close streams, finish in-flight operations within the host termination window and close HTTP, session and database handles. Never mark an uncertain side effect successful because a timer finished. Log queue age and outcomes with bounded, non-personal labels.

### 6. Preserve accessible content across devices

Use separate card links and controls, a focusable named gallery, logical scroll position and one current marker. Follow [WCAG 2.1.1 Keyboard](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) and [WCAG 2.2 SC 2.5.8 Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). The requested 24 × 24 CSS pixel minimum is the project acceptance rule even where WCAG permits spacing or equivalent-control exceptions. An 8 px indicator is visual only. H20 uses relative luminance and the [normal-text contrast threshold](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Check focus, headings, labels, names, text reflow, keyboard reachability, meaningful alt text, reduced motion and forced colors separately.

Use the existing language choice as the common storefront preference. Apply document direction after consistent hydration. Mark fallback content with its actual language. Isolate numbers, identifiers and names, mirror directional icons and retain user text with automatic direction. Limit admin translation scope to customer-facing content, multilingual data entry and outgoing communications. Prefer reserved layout space to z-index changes for H11. Give the order-history link under the “How to order” heading the H15 style while applying H07 copy. Verify a sole founder explicitly. Use a neutral studio heading for an unknown role, the existing plural heading for several people and a visit or omitted state for contact-only content.

## Risks / Trade-offs

- **Stricter clients and old records** → Deploy tolerant readers and updated writers first. Report unknown prices, references, legacy states and gaps for review. Never reinterpret historical snapshots automatically.
- **Uncertain payment versus stock availability** → Release the sales hold once at its deadline and retain a separate payment investigation. Block duplicate collection. Notify staff of a delayed capture and keep the customer informed.
- **Receipt privacy and audience drift** → Keep opaque access links out of logs and public caches, redact diagnostics, revalidate recipient identity and apply withdrawals even to approved batches.
- **External integrations** → Use synthetic or provider test data and stub mail. Render, Vercel, Nginx, Cloudinary and Google configuration must be confirmed independently of repository defaults.
- **Unknown content and roster** → Match exact IDs and current values, verify campaign art and founder identity, and skip uncertain records. Preserve an approved before-image. Do not alter slugs or shared assets to force a label.
- **Overlapping OpenSpec changes** → The two in-flight changes already specify pricing, stock, parallel settlement, customer workflows and storefront behavior. These additions cover observed edge cases. Preserve existing guarantees such as exactly-once settlement, proof approval and independent delivery when reconciling before archive.

## Migration Plan

1. Establish regression fixtures, redact logs and lock down recipients. Add backward-readable fields for references, revision, deadlines, reversals and claims. Verify uniqueness and indexes against a disposable replica set. Review potential collisions before enabling enforcement.
2. Deploy server readers, compatibility responses and worker claims before the matching clients. Compare receipt totals by parent, keep one active settlement authority and isolate disputed values. Enable enforcement after all in-scope writers use current contracts.
3. Roll out staff forms, links and customer UI by capability. Check the actual public API profile and cookie path before expanding traffic. Rehearse content changes on a sanitized copy only after W04 and C01. Phase 5 requires separate content and deployment authorization.
4. Roll back a failing capability by disabling its writer or worker and restoring a compatible reader. Preserve ledger, deduplication keys, queued evidence, previous template versions and audit history. Reconcile claims before restarting. Restore only approved content fields whose after-values still match. Revert external configuration as one tested profile. Never replay a charge, refund, email or coupon increment as part of rollback.

## Open Questions

The deployment operator can supply the active public domains, proxy hop count, platform upload ceiling and termination grace period at verification. The studio can supply current record IDs, full previous titles, campaign artwork, portrait identity and approved translated copy at the content gate. Until verified, use the conditional outcomes in H03–H05, H08–H12 and I01.

## Evidence register

Each numbered entry is one finding. The linked requirement includes the acceptance scenario. “Reproduce” describes the current code path or a specific reported condition to verify with fixtures. The proposed change is pending. Content entries require an exact match and approval before any later write.

### P0 Critical

#### A01 Remove credentials and private values from logs

**P0 Critical · SECURITY** · [Acceptance scenario](specs/account-access/spec.md#requirement-a01-remove-credentials-and-private-values-from-logs)

**Evidence** — `server/src/server.ts:47-72`, `server/src/routes/authRoutes.ts:68-80`, `server/src/routes/enquiryRoutes.ts:18-20`, `server/src/routes/records.ts:34-48`, `server/src/services/mail.ts:23-26`, `server/src/middlewares/errorHandler.ts:14-18,37-46`

**Reproduce** — An ordinary callback includes code and state in originalUrl. Routine tracking, receipt and unsubscribe paths carry reusable tokens. Morgan uses the URL too. Provider paths, failure bodies and cast messages can include customer values.

**Change** — Log request ID, safe route template, method, outcome, duration and bounded error codes. Redact proxy logs, provider diagnostics and validation responses. Keep stacks out of responses outside local development.

**Done when** — Synthetic canaries in path, query, provider failure and invalid fields never appear in captured logs or public errors, including 404s. Operators can still correlate requests.

#### C01 Prevent lost catalog edits

**P0 Critical · BUG** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c01-prevent-lost-catalog-edits)

**Evidence** — `server/src/controllers/adminCatalogController.ts:83-134`, `server/src/models/Product.ts:110-153`, `server/src/models/Category.ts:58-64`, `client/src/pages/admin/AdminCatalog.tsx:283-365`, `client/src/components/admin/VariantEditor.tsx:90-107`, `client/src/components/admin/PrintManagement.tsx:147-158`

**Reproduce** — Two editors open the same product. The second saves a title with an old full price table after a price update. Reading a fresh document then assigning stale values silently reverses the first change.

**Change** — Return a version on each editable resource and require compare-and-swap for edits, toggles and deactivation across all five CRUD families. Submit changed fields, keep immutable keys, and show reload and diff on 409.

**Done when** — Concurrent prices, categories, gallery, sample, template and coupon edits produce one winner and a preserved conflicting draft. Stale hide and delete cannot remove a newer change.

#### C02 Preserve multilingual question labels

**P0 Critical · BUG** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c02-preserve-multilingual-question-labels)

**Evidence** — `client/src/components/admin/VariantEditor.tsx:181-209,95-105`, `server/src/services/customFormSchema.ts:3-16`, `client/src/components/forms/FormSchemaRenderer.js:3-13`

**Reproduce** — Editing a product question with an en/hi/ur label reads only en and replaces the whole object with a string. Saving removes the Hindi and Urdu values. Switching inheritance also discards local edits.

**Change** — Edit each locale independently, support existing plain strings and missing English, retain all metadata, and confirm before discarding overrides. Distinguish inherit from an intentionally empty list.

**Done when** — Editing one language preserves the others, IDs, rules and options. Switching modes and cancelling is lossless. Saved fields render in all three languages.

#### F01 Drop rejected artwork replacements

**P0 Critical · BUG** · [Acceptance scenario](specs/print-files/spec.md#requirement-f01-drop-rejected-artwork-replacements)

**Evidence** — `client/src/pages/Enquiry.tsx:328-331,364-370,751-796,848-855`

**Reproduce** — Select file A, then an oversized B. The input is cleared but React retains A. The next submit clears the error, passes the nonempty check and can send the prior design.

**Change** — Invalidate the previous selection, previews and submission attempt on every failed replacement. Block progress until the new set is accepted. Apply the same rule to source switches.

**Done when** — An invalid replacement or six-file selection cannot submit A. Reselecting valid files updates preview, review and multipart bytes together.

#### M01 Round once in integer paise

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m01-round-once-in-integer-paise)

**Evidence** — `server/src/services/orderPricing.ts:83-102`, `server/src/controllers/enquiryController.ts:96-148`, `server/src/services/catalogAdminContract.ts:450-468`, `server/src/services/catalogReadContract.ts:66-75`, `server/src/services/orderPricing.ts:59-68`

**Reproduce** — Use a 70 g item at 100 paise/kg with no minimum. The calculation yields ceil(7.000000000000001) = 8. At ₹0.29 and 50% the legacy multiplication gives 14.499999999999998, rounded to 14. Legacy ₹1.005 also rounds differently in the catalog and quote.

**Change** — Use one decimal-to-paise adapter, scaled percentages, checked integer products, ceiling per shipment and half-up per monetary line. Apply courier min/max after calculation. Keep explicit zero and immutable old totals.

**Done when** — The two examples yield 7 and 15 paise. Legacy read and quote agree or reject ambiguous precision. Pickup, flat bounds, max zero, large quantities and overflow have explicit tests.

#### M02 Keep unsettled debits visible across stock expiry

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m02-keep-unsettled-debits-visible-across-stock-expiry)

**Evidence** — `server/src/services/stockReservations.ts:134-156`, `server/src/services/orderLocks.ts:20-31`, `server/src/controllers/orderPaymentController.ts:329-348,543-603`, `server/src/controllers/orderController.ts:690-706`

**Reproduce** — A debit is awaiting confirmation when the 30-minute hold expires (`server/src/services/stockReservations.ts:9`). The expiry worker runs every 30 seconds (`server/src/server.ts:199-209`). Cancellation fails all pending attempts. If the capture webhook is delayed or lost the pending-only poller no longer checks that payment.

**Change** — Separate the sales deadline from provider reconciliation. Persist a durable check before release, serialize expiry with settlement and keep uncertain attempts blocked from new collection until authoritative resolution or review.

**Done when** — With the webhook withheld, a delayed capture is found, linked and surfaced once for manual review after expiry. No restored sale, second debit or double stock or coupon release occurs. A timely confirmed advance wins the opposite race.

#### M03 Retire reviewed attempts after verified refunds

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m03-retire-reviewed-attempts-after-verified-refunds)

**Evidence** — `server/src/controllers/orderPaymentController.ts:299-328,478-484,558-580`, `server/src/controllers/recoveryController.ts:74-82`, `server/src/controllers/paymentController.ts:30-47`, `server/src/controllers/enquiryController.ts:45-53`, `client/src/pages/TrackOrder.tsx:209-232`

**Reproduce** — An amount mismatch goes to review while its attempt stays pending. After a full manual refund only the event changes. Reconciliation considers a refunded provider item unresolved and can leave verificationPending true indefinitely. Legacy tracking also lacks the review flag.

**Change** — Lock the parent and related attempt when resolving review. Close only the unmatched obligation after provider confirmation, preserve any separately settled receipt, and expose review, refund and retry eligibility on both DTOs.

**Done when** — A reviewed-only refund stops polling that attempt and permits a fresh checkout only if still due. A second capture refund leaves the first receipt intact. Partial or uncertain refunds remain blocked with a staff action.

#### M04 Preserve counter payment identity across recovery

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m04-preserve-counter-payment-identity-across-recovery)

**Evidence** — `client/src/pages/admin/AdminOrders.tsx:305-325,349-365`, `server/src/controllers/orderPaymentController.ts:133-173,179-201`

**Reproduce** — A ₹200 partial pickup payment on ₹1,000 commits but the response is lost. Reopening the dialog makes a new UUID. Re-entering the same receipt still fits the remaining balance and posts twice.

**Change** — Keep a per-order pending reference across remounts, show prior receipts and reconcile ambiguous responses before offering another collection. Let staff explicitly start a distinct equal payment. Retain server fingerprint checks.

**Done when** — Timeout, refresh and retry resolve to one ₹200 receipt and ₹800 due. An explicitly new ₹200 receipt leaves ₹600. Changed amounts under the same key conflict.

#### M05 Unify financial scope across views

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m05-unify-financial-scope-across-views)

**Evidence** — `server/src/controllers/customerController.ts:87-116,131-149,165-170`, `server/src/controllers/paymentController.ts:49-56`, `server/src/services/finance.ts:112-129`, `server/src/controllers/orderPaymentController.ts:105-111`, `server/src/controllers/orderController.ts:661-674,895-900`, `server/src/controllers/recoveryController.ts:32-35`, `server/src/controllers/orderController.ts:864-875`

**Reproduce** — A verified ₹400 enquiry receipt has a customerId but no orderId. The empty order lookup passes the negative state filter, reducing ₹1,000 of account dues to ₹600 in the list while detail shows ₹1,000. Historical Success rows count in ledger but verified-only reports skip them.

**Change** — Join receipts to matching jobs before summing, compute dues per non-void job, and share unit and confirmed-status rules across ledger, collection, completion, metrics and exports. Quarantine ambiguous historical evidence.

**Done when** — The account list and detail agree at ₹1,000. The legacy receipt appears once in the designated all-sales report. Verified, historical, failed, refunded, overpaid and closed fixtures reconcile by parent.

#### M08 Reconcile reversals of credited receipts

**Staff decision** — After a verified unexpected refund, preserve gross receipts and original prices, subtract the reversal from cash once and suspend collection. The dashboard must show the affected receipt, refund, amount and job. A CSRF-protected admin action must name that exact refund and require a reason. Record actor, time and outcome under the parent lock. A waiver reduces the obligation without counting as revenue. Authorization to recollect restores only the remaining obligation at a permitted checkout stage and never initiates a debit. No recollection on completed, dispatched, cancelled or refund-pending jobs. Keep completed jobs closed. A disputed amount or unverified provider result cannot be waived or recollected. An approved cancellation still requires independent confirmation of every full refund.

**P0 Critical · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m08-reconcile-reversals-of-credited-receipts)

**Evidence** — `server/src/controllers/orderPaymentController.ts:209-243,583-603`, `server/src/controllers/recoveryController.ts:49-58,74-108`, `server/src/services/finance.ts:80-99`, `server/src/models/Payment.ts:53-65`, `server/src/services/orderTransitions.ts:8-13`

**Reproduce** — After a verified ₹1,000 receipt a ₹200 provider refund outside the order cancellation flow leaves the app showing ₹1,000 paid. The webhook ignores refund events, polling selects pending attempts and the recovery path checks full order refunds only. A verified legacy receipt has no equivalent order refund action.

**Change** — Record independently verified reversal amounts against the original receipt for both parent types. Deduplicate by provider refund identity, cap cumulative reversals, reconcile missed events, flag unexpected reversals and freeze further collection until the business outcome is resolved. Keep the existing full-cancellation gate.

**Done when** — One confirmed ₹200 reversal leaves ₹800 net with original receipt and reversal history. Duplicate, delayed, failed, excessive and out-of-order events never double reverse or auto-reopen production. A verified full cancellation leaves zero collectible.

#### N01 Bind contact actions to the displayed order

**P0 Critical · SECURITY** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n01-bind-contact-actions-to-the-displayed-order)

**Evidence** — `server/src/controllers/orderController.ts:477-480,545-549,735-750`, `client/src/pages/admin/AdminOrders.tsx:165-199`, `client/src/components/admin/OrderActions.tsx:50-72,82-96`, `client/src/components/admin/PrintJobSheet.tsx:71`

**Reproduce** — A repeat customer changes phone on order B. Order A still displays the original snapshot, but its WhatsApp action uses the currently populated customer phone and includes A’s tracking token. Searching by A’s old number can miss it.

**Change** — Use one snapshot-first identity for display, search, calls and messages. Flag conflicts, show the intended recipient for confirmation and never silently substitute a different number for a protected link.

**Done when** — Two orders for one profile retain distinct intended recipients. Missing or ambiguous numbers disable sending until verified. The decoded message contains only the selected order and link.

#### O01 Recover ambiguous order submissions

**P0 Critical · BUG** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o01-recover-ambiguous-order-submissions)

**Evidence** — `client/src/pages/Enquiry.tsx:199-200,364-404`, `server/src/controllers/orderController.ts:150-172,383-399,626-646`, `server/src/services/idempotency.ts:13-30`

**Reproduce** — After a committed order loses its response, a page reload or reselecting the identical file creates a new key. A second submission can reserve stock and redeem a coupon again.

**Change** — Keep a short-lived opaque submission reference per authenticated draft across reload, reconcile the original result by key and use a stable payload and file identity. Require explicit confirmation to create a different job after ambiguity. Persist no artwork or contact text.

**Done when** — A lost response, remount and identical file retry produce one order, reservation and redemption. A changed body under the old key returns 409. Deliberate reorder uses a new key.

### P1 High

#### A02 Protect logout and clear the full session

**P1 High · SECURITY** · [Acceptance scenario](specs/account-access/spec.md#requirement-a02-protect-logout-and-clear-the-full-session)

**Evidence** — `server/src/routes/authRoutes.ts:68-71`, `server/src/controllers/authController.ts:7-19`, `server/src/auth/cookies.ts:9-39`, `server/src/middlewares/authMiddleware.ts:60-79`, `client/src/store/useAuthStore.ts:42-47`

**Reproduce** — An authenticated logout without the normal CSRF proof still clears cookies. A session-store destroy error instead exits before cookie clearing and the client leaves the user signed in.

**Change** — Validate the authenticated logout origin and CSRF consistently, allow harmless expired-session cleanup, clear all three cookies with matching scope even on store failure and surface incomplete server cleanup. Clear local identity and scoped data.

**Done when** — Missing or stale proof cannot end a live session. Valid logout, repeat logout and an expired JWT leave no cached account data. A store outage is visible and retryable.

#### A03 Keep parallel Google sign-ins independent

**P1 High · BUG** · [Acceptance scenario](specs/account-access/spec.md#requirement-a03-keep-parallel-google-sign-ins-independent)

**Evidence** — `server/src/auth/authService.ts:32-60`, `server/src/routes/authRoutes.ts:20-49`, `server/src/server.ts:91-115`, `server/src/auth/authService.ts:5`

**Reproduce** — Two starts in the same established OAuth session replace its single state. Returning the older tab first consumes the newer state, destroys the session and yields the explicit callback 401.

**Change** — Use bounded expiring per-attempt state with atomic single consumption and a per-attempt return path. Isolate cookie and cleanup lifetimes so one failed tab cannot discard another. Show a retry page for expired state.

**Done when** — Two valid callbacks in reverse order can finish independently, including first visits. A replay, wrong host or ten-minute expiry cannot sign in or invalidate another valid pending start.

#### A04 Return staff to the requested screen

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/account-access/spec.md#requirement-a04-return-staff-to-the-requested-screen)

**Evidence** — `client/src/components/layout/AdminLayout.tsx:27-46`, `client/src/pages/admin/Login.tsx:47-80,162-180`, `client/src/lib/auth.ts:1-6`, `server/src/auth/authService.ts:32-45`, `server/src/controllers/authController.ts:26-37`

**Reproduce** — A signed-out staff member follows an emailed filtered order or enquiry URL. The layout replaces it with login, then every successful admin callback returns to the dashboard. Admins starting storefront checkout lose that return path too.

**Change** — Preserve only validated internal route identities and typed parameters through login and failure. Honor explicit storefront returns and restrict staff routes by role. Keep the dashboard as staff default.

**Done when** — Filtered orders, a named enquiry, account detail and checkout resume correctly. Customer access denial, malformed IDs, external destinations and protocol-relative paths fall back safely.

#### A05 Separate expiry from connection failures

**P1 High · BUG** · [Acceptance scenario](specs/account-access/spec.md#requirement-a05-separate-expiry-from-connection-failures)

**Evidence** — `client/src/store/useAuthStore.ts:28-47`, `client/src/lib/axios.ts:13-53`, `client/src/lib/queryClient.ts:13-24`, `client/src/components/layout/MainLayout.tsx:22-24`, `client/src/components/layout/AdminLayout.tsx:31-46`, `client/src/pages/Enquiry.tsx:292-303,390-401`

**Reproduce** — A timeout on me looks signed out. Later protected 401s do not consistently update the store. A second login rotates CSRF while another tab prioritizes the old in-memory value and receives 403.

**Change** — Distinguish guest, expired and temporarily unavailable states. On protected 401 clear scoped cache and offer safe return. Refresh identity and CSRF once on a typed mismatch, preserve unsent input, and require explicit retry for writes.

**Done when** — Guest startup is quiet, offline startup is retryable, expiry removes private panels, and two-tab token rotation recovers without silently replaying an order or treating a role denial as expiry.

#### A06 Bound public and expensive API work

**P1 High · SECURITY** · [Acceptance scenario](specs/account-access/spec.md#requirement-a06-bound-public-and-expensive-api-work)

**Evidence** — `server/src/server.ts:77-88,117-145`, `server/src/routes/records.ts:14-16,34-41`, `server/src/routes/authRoutes.ts:68-80`, `server/src/routes/enquiryRoutes.ts:17-20`, `server/src/routes/orderRoutes.ts:17-21`, `server/src/routes/paymentRoutes.ts:8-10`, `server/src/config/cloudinary.ts:19-32`

**Reproduce** — Only the receipt route has a local visits window. Repeated sign-in starts, estimates and upload requests have no equivalent application budget. Each private multipart request can buffer five 20 MiB files.

**Change** — Add configurable shared limits per operation and authenticated actor or trusted client IP, validated IDs, aggregate upload concurrency and bounded multipart fields. Return 429 with retry guidance. Keep verified webhook delivery and normal tracking polling separate.

**Done when** — At the configured limit normal requests succeed. Above it expensive processing is skipped consistently across two instances. Legitimate five-file orders, idle streams, health and payment recovery remain functional.

#### C03 Align quantity range validation across editors

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c03-align-quantity-range-validation-across-editors)

**Evidence** — `client/src/components/admin/pricingSlabs.js:5-21`, `client/src/components/admin/PricingSlabEditor.tsx:14-31`, `client/src/components/admin/VariantEditor.tsx:449-469`, `server/src/services/catalogAdminContract.ts:67-88,134-137`, `server/src/models/Product.ts:159-175`, `server/src/services/orderPricing.ts:59-63`, `docs/ADMIN_CATALOG_API.md:19`

**Reproduce** — The schema accepts 1–9 then 11+, yet a quote for 10 fails. The contract documents gap checks. The API accepts up to 50 rows while the base editor rejects an existing 11-row table.

**Change** — Use one inclusive, ordered validator and limit across base and variant editors and API. Reject internal gaps on new saves, retain a configured minimum or finite last tier, surface existing discontinuities for explicit repair.

**Done when** — Adjacent 9/10 works. Reversed, overlapping, open middle and skipped 10 fail at the offending row. Eleven valid rows round-trip and legacy gaps never invent a price.

#### C04 Select a billable fitting sheet

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c04-select-a-billable-fitting-sheet)

**Evidence** — `server/src/services/variants.ts:31-60`, `server/src/services/catalogAdminContract.ts:144-164`, `client/src/components/checkout/SizePicker.tsx:65-108`, `client/src/pages/Enquiry.tsx:573-592`, `shared/print.d.ts:2-31`

**Reproduce** — At quantity one, an 11 × 17 inch job selecting 18 × 24 fails when a matching 12 × 18 starts at ten. The smaller geometric fit wins before tier lookup even though the larger sheet has a unit rate.

**Change** — Resolve direct shared rates, compatible material, allowed rotation and quantity eligibility before sorting by area and ID. Show requested and billed dimensions before confirmation. Preserve the selected material and reject unsupported precision inline.

**Done when** — One copy selects the eligible larger sheet, ten select the smaller. Test equal areas, rotate disabled, unsupported sizes, invalid rate chains, two decimal places and stock on the billed row. No silent stock substitution.

#### C05 Publish routable catalog canonical links

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c05-publish-routable-catalog-canonical-links)

**Evidence** — `server/src/controllers/catalogController.ts:23-40,76-88`, `client/src/App.tsx:159-175`, `client/src/pages/Catalog.tsx:86-105`, `client/server.mjs:32-36,111-135`, `client/src/lib/catalogPresentation.js:3-15`

**Reproduce** — Category and sample DTOs advertise /categories/:slug and /gallery/:slug. Neither matches React routes. Only the bare gallery redirects. A category deep link also loses its canonical filter on hydration.

**Change** — Build category canonicals from /catalog with encoded category. Point samples to the active product or collection until a real sample route exists. Resolve historical paths and preserve safe filters across client and SSR redirects.

**Done when** — Every emitted canonical resolves to the same public entity before and after hydration. Unicode slugs, trailing slashes and old links work. Irrelevant tracking and sort parameters stay out of canonicals.

#### C06 Carry catalog choices through navigation

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c06-carry-catalog-choices-through-navigation)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:112-135`, `client/src/pages/Catalog.tsx:42-49,96-106`, `client/src/pages/Enquiry.tsx:62-91,164-172,464-469`, `client/src/lib/catalogPresentation.js:3-15`, `server/src/controllers/orderController.ts:348-360`

**Reproduce** — Open a filtered custom catalog, choose a card and use its Catalog link. Only intent reached the product and the return resets all filters. The dormant sample helper emits designId but checkout only submits design selections without a sample.

**Change** — Persist validated category, query, sort and intent in router state with a safe fallback. Map legacy designId to a visible validated designSampleId only for supported matching products, or explicitly ask to reselect. Keep productId and quantity reorder compatibility.

**Done when** — Back and cancel restore the same catalog. Aliases retain intent. Unrelated sample IDs never attach, unsupported sample links explain the fallback, and an explicit reorder wins over an old draft.

#### C07 Keep pagination consistent on reload and filtering

**P1 High · BUG** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c07-keep-pagination-consistent-on-reload-and-filtering)

**Evidence** — `client/src/pages/Catalog.tsx:48-85,175-245`, `server/src/services/catalogReadContract.ts:26-47`, `server/src/controllers/catalogController.ts:145-165`, `server/src/models/Product.ts:155-157`

**Reproduce** — A slow page-two request for filter A fails after switching to B and shows a global error on B. Appended items also outlive a refreshed first page. An invalid newest cursor date silently produces an empty page.

**Change** — Use a single filter-scoped infinite query with cancellation, stable cursor ordering and deduplication across refreshed pages. Reject invalid sort-bound cursor values consistently and expose retry and reset.

**Done when** — Changing filters during either success or failure leaves B clean. Refresh after a name change yields unique IDs in order. Invalid cursor or sort can recover without editing the URL.

#### C08 Align public wire shapes with stored variants

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-catalog/spec.md#requirement-c08-align-public-wire-shapes-with-stored-variants)

**Evidence** — `client/src/lib/catalog.ts:10-30,46-53`, `server/src/controllers/catalogController.ts:25-40,44-58`, `server/src/models/Product.ts:128-134`, `server/src/services/catalogAdminContract.ts:54-60,126-134`, `shared/print.d.ts:2-17`

**Reproduce** — Category reads include localizedDescription, formSchema and formSchemaVersion outside the declared client category shape. A last variant tier can omit maxQty in the write schema. Mixed variants pass through directly even though the shared tier type requires a value or null.

**Change** — Define shared projection types for full categories and product summaries. Normalize open tier ends to null on output including legacy rows. Check real serialized fixtures at API, SSR and client boundaries.

**Done when** — Read and hydrated category fixtures preserve all three fields. A tier saved without an upper bound arrives as null, with identical first and final quantity behavior in both clients.

#### F02 Recover abandoned uploads and cleanup failures

**P1 High · BUG** · [Acceptance scenario](specs/print-files/spec.md#requirement-f02-recover-abandoned-uploads-and-cleanup-failures)

**Evidence** — `server/src/services/privateAssets.ts:12-23,48-74`, `server/src/controllers/adminCatalogController.ts:211-232,358-373`, `client/src/components/admin/PrintManagement.tsx:169-203`, `client/src/components/admin/VariantEditor.tsx:49-74`

**Reproduce** — A template preview uploads publicly before the private create fails. There is no preview cleanup. Standalone asset uploads may never be linked, and failed private destroys are silently settled.

**Change** — Track staged uploads by owner, provider ID and resource type. Claim references on successful save. Reap only expired unreferenced candidates with durable retry and redacted diagnostics.

**Done when** — Abandonment, duplicate template, failed product save and provider deletion failure leave either a live reference or a retryable cleanup record. Shared covers and retained historical files are never deleted.

#### I01 Align production API routing and authentication origins

**P1 High · INFRA/DEV-PROD** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i01-align-production-api-routing-and-authentication-origins)

**Evidence** — `client/src/lib/axios.ts:3-11`, `client/src/lib/auth.ts:2-6`, `client/vercel.json:1-7`, `server/src/server.ts:33-38,77-114`, `server/src/auth/cookies.ts:9-20`, `server/src/config/environment.ts:8-20,45-61`, `nginx.conf:34-43`

**Reproduce** — A Vercel build without an absolute API override uses /api and the catch-all returns index.html. The separate Render origin also requires credentialed cross-site cookies that may be blocked. Production accepts a default HTTP localhost client and arbitrary URL paths.

**Change** — Make the same-site HTTPS proxy the preferred production topology. Alternatively require explicit split origins and a tested cookie policy. Validate origin-only CLIENT_URL, external callback path, forwarded scheme and build-time API base. Fail clearly on HTML API responses.

**Done when** — Both supported deployment profiles return API JSON, sign in and perform a protected mutation. Blocked cookies show actionable recovery without a loop. Development stays HTTP and /api appears once.

#### I02 Drain workers and expose persistent failures

**P1 High · BUG** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i02-drain-workers-and-expose-persistent-failures)

**Evidence** — `server/src/server.ts:149-218`, `server/src/services/orderStream.ts:18-60`, `server/src/controllers/orderPaymentController.ts:583-603`, `server/src/services/stockReservations.ts:134-168`, `server/src/routes/mail.ts:138-149`

**Reproduce** — On TERM the server has no drain handler. Timers only guard within their process. A repeated reconciliation error is rescheduled every minute without attempt accounting. A restart can interrupt a sending campaign or a leased job.

**Change** — Retain listener and timer handles, fail readiness, stop claims, end streams and drain with a bounded deadline before closing DB and session clients. Persist attempts, jittered backoff, last error code and recovery state per job.

**Done when** — A two-instance restart during each job type loses no pending work. Expired claims recover once, ambiguous sends wait for review, and permanent failures surface without hiding new work.

#### I07 Return consistent missing-page and indexing signals

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i07-return-consistent-missing-page-and-indexing-signals)

**Evidence** — `client/server.mjs:55-57,79-102,166-172`, `client/src/App.tsx:159-175,220-227`, `client/src/lib/ssrDocument.js:49-53`, `client/src/lib/metadata.ts:3-17`, `client/vercel.json:1-7`

**Reproduce** — An unknown path falls through to a 200 shell though React displays NotFound. A missing product gets a real SSR 404 and a noindex tag. Client metadata updates never clear that tag when returning to an indexable catalog.

**Change** — Share a route allowlist with SSR and the edge fallback. Render a true 404 for unknown paths, preserve valid deep links and distinguish unavailable upstream data. Set and reset route-owned robots and canonical metadata on navigation.

**Done when** — Direct misses return 404 and noindex. Navigating to a valid catalog restores indexability and exactly one canonical. Valid account and staff routes still load, and temporary upstream errors do not become permanent missing pages.

#### M06 Wait for checkout readiness

**P1 High · BUG** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m06-wait-for-checkout-readiness)

**Evidence** — `client/src/pages/TrackOrder.tsx:19-26,58-108,209-232`, `client/src/pages/CustomerOrderDetail.tsx:144-181`, `client/src/lib/payment.ts:9-21`

**Reproduce** — On slow or blocked script delivery the legacy Pay action creates a payment first, then tries to construct an unavailable Razorpay object. The account flow already waits for the script.

**Change** — Share one lazy loader with a timeout, error and retry path. Await readiness before creating an attempt, serialize clicks and recheck the current due amount. Distinguish dismissal from an unconfirmed debit.

**Done when** — A blocked script creates no attempt. A retry after successful load opens exactly one checkout. A timeout after authorization shows verification status until the server resolves it.

#### M07 Resolve historical pending attempts consistently

**P1 High · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m07-resolve-historical-pending-attempts-consistently)

**Evidence** — `server/src/controllers/paymentController.ts:38-48`, `server/src/controllers/orderPaymentController.ts:477-486,571-602`, `server/src/models/Payment.ts:53-65`

**Reproduce** — For an existing Razorpay enquiry row marked Pending with an expired provider order and no debit, creation reuses the row. Expiry writes only match pending and the scan skips Pending. Repeating checkout can return the same 409 indefinitely.

**Change** — Normalize legacy status predicates for claim, expiry and retry in one service. Constrain by provider, use the same parent lock and isolate rows without verifiable provider evidence for manual review.

**Done when** — A fixture in each supported capitalization closes once on confirmed expiry or settles once on capture. Missing provider evidence never authorizes a second debit.

#### M09 Use an explicit policy for new legacy quotes

**P1 High · PAYMENT/MONEY** · [Acceptance scenario](specs/payment-settlement/spec.md#requirement-m09-use-an-explicit-policy-for-new-legacy-quotes)

**Evidence** — `server/src/controllers/enquiryController.ts:78-81,101-148,164-175,189-205`, `server/src/models/Settings.ts:10-19`, `server/src/models/SiteSettings.ts:121-133`, `server/src/controllers/catalogController.ts:334-365`, `server/src/services/orderPricing.ts:66-102`

**Reproduce** — For a base product with an old ₹10 fixed platform fee, a ₹100 pickup prices at ₹110 through legacy intake and ₹100 through modern checkout. A code published only as a Coupon fails the Offer lookup. The first legacy quote can also create Settings while calculating.

**Change** — Use one read-only shop configuration and advertised promotion policy for new quotes. Adapt legacy units at the boundary, reserve a modern redemption exactly once for accepted intake, and explicitly sunset or separately label historic Offer codes. Keep committed historical amounts untouched.

**Done when** — With identical supported inputs both estimates and submissions agree on fee, code, discount, delivery and advance. No quote creates settings or consumes a redemption. An old receipt still renders its saved policy.

#### N02 Generate links for the correct origin and format

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n02-generate-links-for-the-correct-origin-and-format)

**Evidence** — `server/src/services/mail.ts:40-52,75-83`, `server/src/services/communications.ts:147-159`, `client/vercel.json:1-7`, `client/server.mjs:55-57,170-171`, `client/src/components/PaymentSummary.tsx:96-109`, `server/src/config/environment.ts:7-20`

**Reproduce** — Mail builds the receipt under CLIENT_URL/api. Vite and the Vercel SPA rewrite have no API forwarding here. In SMTP text the separate account proof action exists only in HTML.

**Change** — Use validated public web and API bases with a same-origin proxy default. Generate the same receipt and owner proof links for HTML and text. Preserve token encoding, tracking fallback, legacy details and staff query.

**Done when** — In split and proxied configurations both formats open the expected receipt MIME type and authenticated proof. No internal origin leaks. Legacy and staff messages retain their own destinations.

#### N03 Make all unread alerts reachable

**P1 High · BUG** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n03-make-all-unread-alerts-reachable)

**Evidence** — `server/src/controllers/notificationController.ts:4-10`, `client/src/components/layout/Navbar.tsx:49-64,92-128`, `server/src/services/communications.ts:85-109`

**Reproduce** — With nine unread alerts the badge counts nine but the popover slices eight. Reading the first eight never exposes the ninth. The API also truncates its count at 100 and admin targets open an unfiltered queue.

**Change** — Use an owner-scoped total plus paged or unread-first results, idempotent read state and visible retry. Include the order filter in staff links. Keep account links for owners.

**Done when** — Users can open and clear the oldest of 101 mixed alerts, including from two tabs. Staff land on the correct job. Other recipients cannot read or mark it.

#### N04 Honor the audience staff confirmed

**P1 High · BUG** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n04-honor-the-audience-staff-confirmed)

**Evidence** — `client/src/components/admin/Campaigns.tsx:15-55`, `server/src/routes/mail.ts:68-78,100-137,151-205`

**Reproduce** — The confirmation promises up to the last polled count. A new opt-in between confirmation and send is captured by a fresh audience calculation. A same-size substitution also changes recipients without fresh approval.

**Change** — Bind a preview revision to a private deduplicated audience and text. Send at most its intersection with current consent and provider permissions. Invalidate revised drafts, require renewed confirmation for additions, and keep exclusions counted.

**Done when** — An added subscriber never joins a confirmed batch. Withdrawal, provider block, zero recipients, changed content and a retried send do not widen or duplicate delivery.

#### N05 Resolve uncertain deliveries safely

**P1 High · BUG** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n05-resolve-uncertain-deliveries-safely)

**Evidence** — `server/src/services/communications.ts:123-174`, `server/src/services/mail.ts:9-33`, `server/src/routes/mail.ts:80-99,138-149,201-212`, `server/src/controllers/recoveryController.ts:25-28,64-69`, `client/src/components/admin/Campaigns.tsx:99-125`

**Reproduce** — A Brevo timeout makes a first attempt uncertain. Automatic delivery and retry both exclude it, while dashboard recovery selects six failures and only resets attempts. SMTP errors take the ordinary retry path even after ambiguous acceptance.

**Change** — Add a staff-only evidence and audit step to mark delivered or authorize safe requeue, unify retry guards and outcomes, classify ambiguous SMTP loss and recover expired sending leases without blind resend.

**Done when** — A simulated provider timeout or restart leaves a visible actionable incident. Confirmed delivery is never resent. A verified non-send allows one retry. Locked or stale recovery reports conflict.

#### N06 Isolate milestone failures and bound retries

**P1 High · BUG** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n06-isolate-milestone-failures-and-bound-retries)

**Evidence** — `server/src/services/communications.ts:64-71,111-120,178-230`, `server/src/server.ts:153-176`, `server/src/models/EmailJob.ts:24-41`

**Reproduce** — If an email upsert repeatedly rejects the first queued update, publishUpdates throws before processing later jobs or the notification loop. The same update stays at the front.

**Change** — Separate notification and mail scheduling, catch per event, retain deterministic recipient keys and persist bounded backoff, attempts and operator recovery. Continue unrelated work.

**Done when** — One poison event cannot starve the next 50 jobs or notifications. Replay after partial fan-out produces one row per recipient and a diagnosable failed event.

#### N07 Unify phone destinations

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n07-unify-phone-destinations)

**Evidence** — `client/src/components/layout/StudioNavigation.tsx:28-49`, `client/src/lib/whatsapp.js:1-12`, `client/src/components/admin/OrderActions.tsx:54-72,82-96`, `client/src/pages/CustomerOrderDetail.tsx:278-284`, `client/src/components/layout/MainLayout.tsx:55-64`

**Reproduce** — A shop number with an Indian trunk zero and ten digits produces a leading-zero wa.me destination in the floating link. The helper removes that zero and staff uses another validation rule. The helper also accepts any nonempty digit string.

**Change** — Use one region-aware phone formatter for the verified N01 recipient and shop. Produce international digits for WhatsApp and a leading plus for calls. Omit invalid destinations and encode the message exactly once.

**Done when** — Indian local, trunk, country-prefixed and supported international examples reach the same intended contact across pages. Invalid inputs hide actions. Decoding once preserves line breaks, ampersands, Urdu and the intended URL.

#### O02 Bound coupon holds without tracked stock

**P1 High · PAYMENT/MONEY** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o02-bound-coupon-holds-without-tracked-stock)

**Evidence** — `server/src/controllers/orderController.ts:499-531,594-609`, `server/src/services/stockReservations.ts:20-34,134-155`, `server/src/services/orderLocks.ts:20-31`, `server/src/services/orderTransitions.ts:7-10`

**Reproduce** — An untracked product with a positive advance consumes the last coupon use at creation. Abandoning before payment creates no reservation for the expiry scan. Only staff cancellation can free the use.

**Change** — Attach an unpaid deadline to the order independently of inventory. Reuse the locked cancellation and release path after the proposed 30-minute hold. Keep paid, zero-advance and unresolved attempts separate.

**Done when** — With one redemption left only one concurrent submission succeeds. Abandonment eventually reopens it exactly once with and without stock. Settled or disputed jobs follow the payment decision.

#### O03 Validate custom answers where they are entered

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o03-validate-custom-answers-where-they-are-entered)

**Evidence** — `client/src/components/forms/FormSchemaRenderer.js:14-46,66-68`, `client/src/components/checkout/PrintBrief.tsx:126-137`, `server/src/services/customFormSchema.ts:72-115`, `server/src/controllers/orderController.ts:288-292`, `client/src/pages/Enquiry.tsx:328-337,390-401`

**Reproduce** — A short text answer uses min and max instead of minLength and maxLength, so it can reach final submit. The controller flattens keyed errors. A required checkbox disallows explicit false in HTML but the server accepts false.

**Change** — Bind the correct native constraints, use explicit yes/no for a required boolean, preserve keyed server issues and focus the first invalid field on the right step. Apply the same rule to curated and custom fields.

**Done when** — Text bounds, whitespace, numeric zero, false, missing values, leap days and removed select options give consistent inline results without losing valid inputs.

#### O04 Prevent stale drafts and mismatched design choices

**P1 High · BUG** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o04-prevent-stale-drafts-and-mismatched-design-choices)

**Evidence** — `client/src/pages/Enquiry.tsx:46-74,131-179,264-290,318-326,948-963`, `client/src/lib/orderDraft.js:19-57`, `client/src/components/layout/Navbar.tsx:315-321,445-452`

**Reproduce** — Entering design saves resumeToDetails even when already signed in. Leaving the job and using a fresh /enquiry link restores the previous product and can skip step one. Options are stored separately without age or account binding.

**Change** — Distinguish a one-time OAuth continuation from an explicit resume or new order. Bind non-sensitive choices to a short-lived nonce, consume on return, validate product, stock, form and policy again, and offer discard.

**Done when** — A fresh start cannot resume an abandoned or other account’s selection. Intent, quantity, coupon and sizing survive a valid callback. Disabled storage or obsolete choices return to editable step one with an explanation.

#### O05 Keep modern and legacy intake consistent

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o05-keep-modern-and-legacy-intake-consistent)

**Evidence** — `server/src/controllers/enquiryController.ts:83-110,185-219,251-292`, `server/src/controllers/orderController.ts:207-218,278-290,401-420`, `server/src/services/stockReservations.ts:20-56`, `server/src/models/Enquiry.ts:69-88`

**Reproduce** — A hidden category with a still-active base product is rejected by the modern order flow but accepted by legacy intake, which checks only category existence and uses category fields alone. Customer creation precedes upload and a repeat submit has no key.

**Change** — Apply shared availability, bounded quantity and effective form rules to new intake. Stage files first and atomically persist customer and enquiry with an idempotency reference. Keep historical tracking and the legacy quote unit adapter.

**Done when** — Hidden or changed categories and over-limit quantities fail before side effects. A failed upload leaves no customer record. Identical retry creates one enquiry with the effective form and correct customer.

#### O06 Keep private order DTOs minimal

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o06-keep-private-order-dtos-minimal)

**Evidence** — `server/src/controllers/orderController.ts:652-678,690-715`, `server/src/controllers/customerController.ts:14-24,125-150`, `server/src/models/Order.ts:161-176,266-281`, `client/src/pages/CustomerOrders.tsx:102-135`

**Reproduce** — The owner list spreads full orders including attachment storage keys that detail strips. Customer profile returns order internals after excluding only attachments. The list UI needs only summary fields.

**Change** — Define explicit shared list, profile, detail and staff projections with scoped IDs, approved receipt fields and signed-access paths. Remove provider storage keys, queue state and replay metadata from unrelated reads.

**Done when** — Serialized fixtures omit storage keys, request fingerprints and pending jobs. Owner detail can still request its own files. The list shows the same paid and remaining amounts as detail.

#### O07 Close the quote and submission contract gap

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o07-close-the-quote-and-submission-contract-gap)

**Evidence** — `shared/print.d.ts:39-52,70-85`, `client/src/pages/Enquiry.tsx:339-363`, `server/src/controllers/orderController.ts:191-205,327-346`, `server/src/services/orderPricing.ts:61-68,143-164`

**Reproduce** — The shared submission requires total and advance, but an older base-product client omitting them and the revision can order after a price change without acknowledging it. A slab missing both price fields also becomes zero in the calculation.

**Change** — Require valid quote acknowledgement for modern intake, with an explicit compatibility window for existing total-and-advance clients. Reject unpriced rows and strictly parse general contact, custom and address fields while retaining real free offers.

**Done when** — An omitted or changed quote cannot commit and returns a reviewable current price. A real zero price still works. Unsupported keys are rejected or stripped and server totals always win.

#### R01 Use Indian business calendar boundaries

**P1 High · PAYMENT/MONEY** · [Acceptance scenario](specs/order-records/spec.md#requirement-r01-use-indian-business-calendar-boundaries)

**Evidence** — `server/src/controllers/customerController.ts:156-174`, `client/src/pages/admin/AdminCustomers.tsx:17-21`, `server/src/routes/records.ts:108-120`, `client/src/pages/admin/AdminSettings.tsx:77-81`

**Reproduce** — A payment at 00:15 IST on 1 July belongs to June under the UTC month aggregation. The export’s Indian calendar day is already July. Month 13 silently rolls forward.

**Change** — Choose the month in Asia/Kolkata, validate the calendar month and use half-open Indian boundaries for each report’s own event timestamp. Label created and settled dates distinctly.

**Done when** — 00:00 IST and the final millisecond of June land in adjacent correct buckets even on a UTC device. Invalid months return 400 and same-event totals agree.

#### R02 Expose controlled tracking link renewal

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/order-records/spec.md#requirement-r02-expose-controlled-tracking-link-renewal)

**Evidence** — `server/src/routes/records.ts:34-68`, `client/src/components/admin/OrderActions.tsx:50-124`, `client/src/pages/admin/EnquiryDetail.tsx:94-108`, `server/src/services/mail.ts:40-52`

**Reproduce** — Staff can copy an existing link but there is no renew caller. Parallel renewals also replace the token by ID alone, so a copied replacement can immediately be stale.

**Change** — Expose a confirmed, version-checked renewal for both record kinds. Warn that previous tracking and receipt links expire, audit the actor without recording the token, and refresh all link producers.

**Done when** — Only one stale-tab renewal succeeds. Old links stop resolving, new copy, receipt and future mail agree, and no message is sent automatically.

#### R03 Validate carrier destinations before dispatch

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/order-records/spec.md#requirement-r03-validate-carrier-destinations-before-dispatch)

**Evidence** — `server/src/controllers/orderController.ts:901-919`, `client/src/pages/CustomerOrderDetail.tsx:516-527`

**Reproduce** — A staff dispatch submitted with the value `https://` passes the prefix check. The customer detail then offers a tracking link with no host.

**Change** — Parse the optional destination with a URL parser, require HTTPS and a hostname, reject credentials and malformed input, and mirror the rule in the dispatch form. Show carrier and number without a link for historical invalid values.

**Done when** — A missing URL remains allowed. A hostless or invalid value cannot advance dispatch. A valid encoded carrier link survives the response and opens with safe external-link attributes.

#### R04 Make export scope visible and reproducible

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/order-records/spec.md#requirement-r04-make-export-scope-visible-and-reproducible)

**Evidence** — `client/src/pages/admin/AdminOrders.tsx:74-89,111-128`, `client/src/components/admin/OrderActions.tsx:6-36`, `server/src/controllers/orderController.ts:722-754`, `server/src/routes/records.ts:108-142`

**Reproduce** — Searching one order narrows the list, but Download order history sends state, payment and dates only. With empty state it can also include legacy enquiries absent from the order list. A multi-state value becomes a single legacy status string.

**Change** — Expose explicit current-results and all-history choices. Share normalized search, state sets and payment filters per record kind, preview count and scope, and display no-results, invalid range and over-limit feedback before download. Retain individual exports.

**Done when** — The same filtered fixtures yield the same IDs across all pages, print, CSV and PDF. Combined history requires explicit selection. Exactly 500 rows work and 501 prompts a narrower range without silently dropping rows.

#### W01 Restore the legacy enquiry work queue

**P1 High · BROKEN-LINK/REDIRECT** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w01-restore-the-legacy-enquiry-work-queue)

**Evidence** — `client/src/App.tsx:195-227`, `client/src/components/layout/AdminLayout.tsx:19-25`, `client/src/pages/admin/Dashboard.tsx:89-112`, `server/src/routes/enquiryRoutes.ts:20-26`, `server/src/controllers/enquiryController.ts:297-321`, `client/src/pages/admin/EnquiryDetail.tsx:22-41,68`

**Reproduce** — A submitted legacy enquiry has a protected list endpoint and staff detail route, but no list caller or dashboard navigation. Staff without the email or ID cannot find it. Back always goes home.

**Change** — Add a paged, searchable legacy queue within admin orders, with direct detail links, retained filters, loading, retry and empty states. Support legacy capture incidents in the dashboard.

**Done when** — An authorized user can find a submitted enquiry, open its proof workflow and return to the same page. Old email links still work and customers cannot access the queue.

#### W02 Complete legacy proof revisions and display answers

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w02-complete-legacy-proof-revisions-and-display-answers)

**Evidence** — `client/src/pages/admin/EnquiryDetail.tsx:113-123,160-190`, `server/src/controllers/enquiryController.ts:244-252,337-353,401-418`, `client/src/pages/TrackOrder.tsx:165-205`, `server/src/routes/enquiryRoutes.ts:16-25`, `server/src/models/Enquiry.ts:99-122`

**Reproduce** — A nested categoryFields object displays as [object Object]. A revision-requested enquiry with a previous proof still hides upload because the UI tests URL presence. Public tracking only offers approval.

**Change** — Render answers by snapshot label, preserve line direction and expose stage-based revision requests with note and proof version. Recheck the exact proof on decision and retain the previous private reference for history.

**Done when** — An older enquiry can request changes, receive version two and approve only version two. Nested fields, false and zero are legible. Stale decisions and closed uploads fail without advancing payment.

#### W03 Recover conflicting settings drafts

**P1 High · BUG** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w03-recover-conflicting-settings-drafts)

**Evidence** — `client/src/pages/admin/AdminSettings.tsx:85-147,228-229,727-739`, `server/src/controllers/adminCatalogController.ts:375-392`, `server/src/services/catalogAdminContract.ts:375-426`, `server/src/models/SiteSettings.ts:98-112`

**Reproduce** — After another editor saves, the stale settings draft masks refreshed data and resends its old expectedVersion on every retry. The server also accepts an omitted version.

**Change** — Require a version for interactive writes and supply a 409 compare, reload and reapply flow preserving unsaved values. Keep blank maximum mapped to null, numeric zero distinct and omission unchanged.

**Done when** — Two sessions cannot silently overwrite. The loser can reconcile without page reload. Blank clears the ceiling, zero persists and a ceiling below the minimum fails inline.

#### W04 Version actual form changes on the server

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w04-version-actual-form-changes-on-the-server)

**Evidence** — `client/src/pages/admin/AdminCatalog.tsx:312-330`, `server/src/services/catalogAdminContract.ts:39-53`, `server/src/controllers/adminCatalogController.ts:117-125`, `server/src/controllers/orderController.ts:278-292,400-413,567-572`

**Reproduce** — Replacing a category photo submits the same fields with version plus one, rejecting an in-flight checkout. A direct form edit can omit the increment or assign an arbitrary version.

**Change** — Compare canonical ordered field definitions under the record lock and own the increment on the server. Track the effective product override revision separately from category changes and refresh only affected forms.

**Done when** — Rename, cover and no-op edits preserve valid quotes. Changed required fields increment once and stale buyers re-review with compatible answers intact. Old order snapshots stay fixed.

#### W05 Clear optional product values explicitly

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w05-clear-optional-product-values-explicitly)

**Evidence** — `client/src/pages/admin/AdminCatalog.tsx:283-295,331-359`, `server/src/services/catalogAdminContract.ts:141-143,191-197`, `server/src/controllers/adminCatalogController.ts:137-151,177-184`, `client/src/components/admin/VariantEditor.tsx:96-105`

**Reproduce** — Erasing a saved shipping weight omits the property, so the next quote still uses the old grams. Product imageUrl rejects an empty string while gallery removal is a separate path. Category blank clearing already exists.

**Change** — Specify patch semantics per resource. Use nullable weight with explicit unset and a courier warning. Clear photos through gallery replacement and derive the cover. Validate merged sizing when rows are removed.

**Done when** — Omitted weight persists, null clears, and weight-based courier without grams is unavailable. Empty gallery removes the cover, category blank still clears, and sizes cannot leave dangling rules.

#### W06 Support template versions and personalisation

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w06-support-template-versions-and-personalisation)

**Evidence** — `client/src/components/admin/PrintManagement.tsx:161-205,717-811`, `server/src/models/DesignTemplate.ts:22-36`, `server/src/services/catalogAdminContract.ts:223-254`, `server/src/controllers/catalogController.ts:238-255`, `client/src/pages/Enquiry.tsx:731-746`

**Reproduce** — The upload always sets version 1 and no fields. A second file for the same product and code conflicts with the unique index. Staff cannot configure questions that checkout supports.

**Change** — Offer the next immutable version, validated unique field keys and required labels. Preview and confirm replacement or deactivation, handle concurrent version conflicts, and keep historical files addressable.

**Done when** — A second version is selectable with its questions. Existing orders retain version one. Duplicate keys and stale replacements fail before leaving uploads behind.

#### W07 Refresh dependent admin and storefront data

**P1 High · BUG** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w07-refresh-dependent-admin-and-storefront-data)

**Evidence** — `client/src/components/admin/PrintManagement.tsx:131-158`, `client/src/pages/admin/AdminCatalog.tsx:144-157`, `client/src/pages/admin/AdminSettings.tsx:111-125`, `client/src/pages/admin/AdminOrders.tsx:349-355`, `client/src/lib/liveOrders.ts:5-29`, `client/src/lib/queryClient.ts:12-23`, `client/src/pages/admin/AdminCustomers.tsx:12-21`

**Reproduce** — Saving print rates misses quote invalidation. Recording cash invalidates orders and stock but not customer totals or metrics. Navigating back inside the 60-second fresh window can show old values without an active stream.

**Change** — Centralize key factories and invalidate affected quote, availability, promotion, customer, notification, metrics and operation queries on committed actions. Add a bounded fallback for lists without EventSource.

**Done when** — With streaming disabled a pricing edit and offline payment update the next quote and customer screens without a hard reload. Unrelated drafts and user scopes are retained.

#### W08 Expose complete customer and inventory lists

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w08-expose-complete-customer-and-inventory-lists)

**Evidence** — `server/src/controllers/customerController.ts:73-87`, `client/src/pages/admin/AdminCustomers.tsx:6-21,43-94`, `server/src/controllers/adminCatalogController.ts:90-94,236-245`, `client/src/components/admin/PrintManagement.tsx:96-128,879-937`, `client/src/pages/admin/AdminCatalog.tsx:406-426`

**Reproduce** — The 101st matching customer and the 101st stock adjustment have no continuation. Catalog CRUD and inventory instead read entire collections for client filtering.

**Change** — Introduce stable cursor plus ID ordering, server filters and total or hasMore. Migrate selectors and lists together, retaining selected records across pages and distinguishing loading, retry, empty and end.

**Done when** — Fixtures beyond 100 rows remain reachable without duplicates, including equal timestamps. Search and visibility reset paging and every editor can still select the last product.

#### W09 Make coupon type changes unambiguous

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w09-make-coupon-type-changes-unambiguous)

**Evidence** — `client/src/pages/admin/AdminSettings.tsx:184-225,926-964`, `server/src/services/catalogAdminContract.ts:302-345,471-479`, `server/src/models/Coupon.ts:49-65`, `server/src/controllers/adminCatalogController.ts:117-125,203-209`

**Reproduce** — A percentage coupon with a discount cap cannot become fixed by an update containing a valid fixed amount. The saved cap survives assignment, null fails parsing and model validation rejects a cap on fixed discounts. The screen offers creation and activation only.

**Change** — Accept explicit removal of optional limits, normalize incompatible fields on a confirmed type change and validate the merged record under version control. Add a constrained edit form with a before and after discount preview. Preserve used counts and past order snapshots.

**Done when** — A capped percentage converts to a fixed amount and back. Omission keeps compatible limits, null clears allowed ones and reducing the limit below current uses fails without a partial update.

#### W11 Connect stock adjustments to sellable sizes

**P1 High · CONTRACT-MISMATCH** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w11-connect-stock-adjustments-to-sellable-sizes)

**Evidence** — `client/src/components/admin/PrintManagement.tsx:218-228,841-853`, `client/src/components/admin/VariantEditor.tsx:317-331`, `server/src/controllers/adminCatalogController.ts:247-288`, `client/src/lib/catalogPresentation.js:35-53`, `server/src/services/stockReservations.ts:20-32`

**Reproduce** — A size uses stock key blue. A positive adjustment typed as bleu creates a separate row. No units are available for blue even though the adjustment succeeded. The same problem occurs on changing an active key without moving its inventory.

**Change** — Offer actual keys, available quantities and an explicit new-key workflow for unconfigured inventory. Check active dependencies on key changes and require a reviewed transfer for existing stock. Preserve shared keys, case rules and outstanding reservations.

**Done when** — A stray key cannot silently create unsellable stock. Valid shared keys, default untracked stock, held stock and intentional first setup work consistently in catalog, quote and reservation.

### P2 Medium

#### F03 Make missing design previews actionable

**P2 Medium · UI/UX** · [Acceptance scenario](specs/print-files/spec.md#requirement-f03-make-missing-design-previews-actionable)

**Evidence** — `client/src/pages/Enquiry.tsx:716-731`, `client/src/components/catalog/ProductImage.tsx:12-38`, `client/src/pages/admin/AdminCatalog.tsx:1110-1120`

**Reproduce** — A template preview returning 404 leaves a raw image with empty alt and only the title on its button. Two designs with the same title cannot be distinguished. The saved category image preview also uses a raw image.

**Change** — Reuse a bounded image fallback with a visible unavailable state, distinct template code and version, descriptive button name and retry. Suppress only decorative alt text. Give staff a replace action and the actual format, size and recommended aspect ratio.

**Done when** — Broken or slow previews do not collapse choices or substitute unrelated artwork. Two equal titles remain distinguishable by keyboard and screen reader. Valid images recover on URL change.

#### H01 Give card galleries a visible keyboard path

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h01-give-card-galleries-a-visible-keyboard-path)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:9-44,53-91,131-145,186`, `client/src/index.css:38-47,729-731`

**Reproduce** — A multi-photo card nests buttons inside a product link. The scroll track has no tab stop or arrow handler, and desktop previous and next controls are transparent until hover. Native buttons already have some keyboard support.

**Change** — Separate navigation and slider controls, name the focusable region, add focus-visible and focus-within states and handle logical arrows, Home and End. Preserve ordinary Tab exit and reduced motion.

**Done when** — Keyboard alone reaches each photo and the separate product link. Only that link navigates. Focus remains visible, no nested controls or scrollable-region-focusable failure remains, and one image adds no redundant controls.

#### H02 Separate dot hit areas

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h02-separate-dot-hit-areas)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:93-105`, `server/src/services/catalogAdminContract.ts:143`

**Reproduce** — With three photos, inactive buttons are 6 × 6 CSS px at the default root size and adjacent centres can be 12 px apart. The active target is only 6 px high.

**Change** — Use at least 24 × 24 CSS px per button with non-overlapping spacing independent of the visual marker. Window or scroll the indicators when up to 12 do not fit.

**Done when** — Measured targets are at least 24 × 24 for active and inactive states. Each centre selects just one image, even at 320 px with 12 photos and enlarged text.

#### H03 Verify Election posters copy

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h03-verify-election-posters-copy)

**Evidence** — `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

**Reproduce** — Reported content only. A record with effective English text “Election Poster” displays that singular label. No matching application literal was found.

**Change** — Identify one approved category by ID and exact prior values. Set the effective English label to “Election posters” in the base and applicable English override. Keep the slug, other languages and form version.

**Done when** — Home and catalog display “Election posters” for that record if featured. Duplicate, absent or changed records produce no write and a second pass proposes nothing.

#### H04 Verify Premium cards copy

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h04-verify-premium-cards-copy)

**Evidence** — `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

**Reproduce** — Reported content only. A category with name or localizedName.en “Premium Card” supplies that visible label. No matching application literal was found.

**Change** — Match the approved category ID and old English values, set “Premium cards” and coordinate the cover on that same record. Keep the slug and translations.

**Done when** — Home if featured, catalog and category heading agree on “Premium cards”. No other card or order snapshot changes, and a repeated pass is empty.

#### H05 Verify Potli bags copy

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h05-verify-potli-bags-copy)

**Evidence** — `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

**Reproduce** — Reported content only. A category with effective English name “Potli” renders without the product noun. No matching application literal was found.

**Change** — Apply “Potli bags” only to the identified category’s existing English source fields with before-value guards. Preserve the product name, slug and translations.

**Done when** — The category and its filter show “Potli bags” without renaming similarly titled products. Unmatched records are reported and a second pass is empty.

#### H06 Clarify the delivery step

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h06-clarify-the-delivery-step)

**Evidence** — `client/src/pages/Home.tsx:564-585`

**Reproduce** — The final process heading reads “Collect or get delivery” in English.

**Change** — Replace it with “Pick up or receive delivery” and review equivalent Hindi and Urdu wording without changing fulfillment values.

**Done when** — All three locales distinguish pickup and delivery. The new English text fits the final step at phone and desktop widths.

#### H07 Shorten the order history action

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h07-shorten-the-order-history-action)

**Evidence** — `client/src/pages/Home.tsx:586-594`, `client/src/pages/CustomerOrders.tsx:52-83,130-135`, `client/src/pages/CustomerOrderDetail.tsx:311-321`

**Reproduce** — The process link says “Track an order or print again” and leads to account history.

**Change** — Use “Track or reorder” and equivalent localized labels, retaining the account destination and the existing detail-to-reorder path.

**Done when** — Signed-out users can resume order history after login. Signed-in users can reach tracking and start a new order from detail. Empty history offers the catalog.

#### H08 Verify the bridal potli title

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h08-verify-the-bridal-potli-title)

**Evidence** — `server/src/models/Product.ts:110-124`, `server/src/controllers/catalogController.ts:44-57`, `client/src/components/catalog/ProductCard.tsx:112-118,145-151`, `client/src/pages/Enquiry.tsx:517-521`

**Reproduce** — Reported content only. A title beginning “Epics Embroidered Bridal Potli Batwa Bags...” would appear unabridged in the heading. The full stored string is unknown and absent from source.

**Change** — Obtain the full before-value and product ID. Update the base English title and matching English override to “Embroidered Bridal Potli Bags”. Never select by prefix alone.

**Done when** — The correct card and product show the approved short title. A similar product, historical snapshots, SEO overrides, slugs, price and inventory remain unchanged.

#### H09 Verify the campaign poster title

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h09-verify-the-campaign-poster-title)

**Evidence** — `server/src/models/Product.ts:110-124`, `server/src/controllers/catalogController.ts:44-57`, `client/src/components/catalog/ProductCard.tsx:112-118,145-151`, `client/src/pages/Enquiry.tsx:517-521`

**Reproduce** — Reported content only. An English title “Poster 1” does not identify the depicted campaign. Neither this literal nor the artwork identity is verified in source.

**Change** — Verify the stable ID, previous text and depicted campaign with the studio before using “Samajwadi Party Campaign Poster”. Change only applicable English name fields.

**Done when** — The verified product shows the exact title on both surfaces. A different party, missing image, duplicate title or changed before-value blocks the change and leaves the record untouched.

#### H10 Choose the correct studio introduction

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h10-choose-the-correct-studio-introduction)

**Evidence** — `client/src/pages/Home.tsx:407-458,476-528`, `client/src/pages/ShopInformation.tsx:40-46`, `server/src/models/SiteSettings.ts:69-95`

**Reproduce** — A sole owner, a manager portrait alone and multiple named staff all satisfy hasTeam. The heading is always “Meet the team”. The stored role says owner, not necessarily founder.

**Change** — Use “Meet the founder” only for a confirmed sole founder. Distinguish a sole manager or editor, multiple people, experience only and contact only. Share the localized rule with About.

**Done when** — A verified founder gets the requested title. Multiple people retain “Meet the team”. A portrait failure cannot change the person’s role. Anonymous or empty states use neutral wording or omit the section.

#### H11 Keep the chat control clear of search

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h11-keep-the-chat-control-clear-of-search)

**Evidence** — `client/src/components/layout/StudioNavigation.tsx:28-60`, `client/src/index.css:393-445`, `client/src/pages/Home.tsx:242-277`, `client/src/pages/Home.css:188-226`

**Reproduce** — Reported overlap, awaiting viewport confirmation. With a shop phone the fixed chat link sits 82 px plus the safe inset above the mobile bottom edge. Scroll until the category search occupies that same right-side band.

**Change** — Reserve a separate dock slot or move chat into normal flow when space is constrained. Use logical positioning, preserve keyboard access and prevent collisions with search, notifications, navigation and checkout.

**Done when** — At 320, 375, 768 and 1280 px, scrolling or focusing search and opening the soft keyboard leaves both controls reachable with no intersecting hit areas. Check RTL, zoom and safe insets.

#### H12 Verify the Premium cards cover

**P2 Medium · DATA/CONTENT (DB/CMS)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h12-verify-the-premium-cards-cover)

**Evidence** — `client/src/pages/Home.tsx:30-35,213-225,231-239,306-336`, `server/src/controllers/catalogController.ts:25-33,145-168`, `server/src/controllers/adminCatalogController.ts:177-184,358-372`, `client/src/pages/admin/AdminCatalog.tsx:321-331,357-365`

**Reproduce** — Reported mismatch, live source unknown. Home takes category.imageUrl, then the first matching product image on the fetched page, then invitation-portrait-768.webp for wedding categories. An absent or failed selected URL renders an illustration.

**Change** — Inspect the chosen URL and category ID. Upload an approved representative cover through Categories if absent or wrong. Correct erroneous product media only after separate confirmation. Test the fallback chain without replacing the shared local asset.

**Done when** — The approved category displays its cover after cache refresh. A blank, broken or off-page fallback remains legible and unrelated categories, products and old orders are unchanged.

#### H13 Align card titles, prices and three-item rows

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h13-align-card-titles-prices-and-three-item-rows)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:132-186`, `client/src/index.css:724-739`, `client/src/pages/Home.css:265-269,436-452`, `client/src/pages/Home.tsx:59-62,385-391`, `client/src/pages/Catalog.tsx:184-187`

**Reproduce** — The description has a two-line clamp, the title has none. Price already uses an auto margin. A long heading can expand the row and auto-fill reserves an empty fourth column for three cards on wide screens.

**Change** — Clamp the title to two lines with script-aware line height, reserve title and price blocks, stretch siblings and balance exactly three items using count-aware tracks. Preserve mobile snap and full accessible names.

**Done when** — One to four items, long Urdu and Hindi names, unavailable stock and area prices align by row without clipping the price. Three fill a wide row evenly. Full names remain available on detail.

#### H14 Clarify gallery position

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h14-clarify-gallery-position)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:93-105`

**Reproduce** — A dark translucent rounded background already exists. Inactive marks are about 6 px and active is 16 × 6. The current slide lacks a programmatic current marker.

**Change** — Use 8 px visible dots inside the larger targets, retain a dark translucent pill with sufficient contrast, and expose current state visually and through aria-current.

**Done when** — A light or dark photo retains a distinct current indicator and 8 px marks. One current button follows swipe, keys and click without resizing hit boxes.

#### H15 Style the How to order action

**P2 Medium · UI/UX** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h15-style-the-how-to-order-action)

**Evidence** — `client/src/pages/Home.tsx:574-594`, `client/src/pages/Home.css:270-276,309-319,407-423`

**Reproduce** — “How to order” is the heading. The actionable element beneath the steps is the account link with a thin top border and hover color.

**Change** — Style that link as a cream pill with dark text, focus outline, hover and pressed states. Retain the heading, link semantics and H07 label.

**Done when** — Text contrast reaches 4.5 to 1 and focus contrast 3 to 1. The pill wraps cleanly in all locales, and keyboard activation opens account history.

#### H16 Identify footer contact links at rest

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h16-identify-footer-contact-links-at-rest)

**Evidence** — `client/src/components/layout/MainLayout.tsx:52-65`, `client/src/pages/ShopInformation.tsx:56-64`

**Reproduce** — Phone and email are anchors with hover-only underlines. Touch users have no persistent underline, unlike the shop information page.

**Change** — Use persistent offset underlines, visible keyboard focus, isolated text and wrapped long values. Retain conditional rendering and correct tel and mailto destinations.

**Done when** — Both present links are underlined before interaction. Phone-only, email-only, neither, and long mixed-direction values work without empty targets.

#### H17 Synchronize gallery direction and motion

**P2 Medium · I18N/RTL** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h17-synchronize-gallery-direction-and-motion)

**Evidence** — `client/src/components/catalog/ProductCard.tsx:32-51,75-90`, `client/src/pages/Home.tsx:616-622`, `client/src/pages/Catalog.tsx:109-114`, `client/src/index.css:38-47`, `client/src/App.tsx:87-100`

**Reproduce** — Urdu mirrors arrow icons but the track writes positive offsets and divides signed scrollLeft by width. A swipe with scrollLeft equal to negative one width selects index −1. Explicit smooth movement also bypasses the CSS reduced-motion default.

**Change** — Select a child by logical index and measure the visible slide relative to its container. Bound indices after resize, photo or language changes. Disable requested smooth motion for reduced motion in galleries and hash navigation.

**Done when** — At three photos both directions show the requested image and exactly one current indicator after swipe, key, button, resize and locale switch. Reduced motion produces no animated scroll.

#### H18 Apply the selected language across the storefront

**P2 Medium · I18N/RTL** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h18-apply-the-selected-language-across-the-storefront)

**Evidence** — `client/index.html:1-3`, `client/src/lib/studio.ts:12-27`, `client/src/components/layout/StudioNavigation.tsx:5-37`, `client/src/components/layout/MainLayout.tsx:26-75`, `client/src/components/layout/Navbar.tsx:236-261`, `client/src/pages/Catalog.tsx:109-120,169-181`, `client/src/components/catalog/ProductCard.tsx:118-120,147-166`, `client/src/pages/ShopInformation.tsx:16-53`

**Reproduce** — Select Urdu then open the catalog and a policy page. The catalog wrapper switches direction but sort, errors, navigation and policy chrome retain English. The document language remains en. Missing localized names fall back directly to the base even with a distinct English override.

**Change** — Set document language and direction after hydration and on change. Localize shared navigation, footer, statuses, image labels, collection controls and information pages. Use nonblank requested locale, English override, base text in order. Label untranslated approved legal content with its actual language.

**Done when** — All three locales persist through reload and direct navigation without hydration warnings. A fixture with blank Urdu and a distinct English override uses the override. Legal fallback, isolated phone numbers and long names read in the intended order.

#### H19 Finish multilingual checkout and account states

**P2 Medium · I18N/RTL** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-h19-finish-multilingual-checkout-and-account-states)

**Evidence** — `client/src/pages/Enquiry.tsx:437-469,805-835,887-909`, `client/src/components/checkout/PrintBrief.tsx:107-130`, `client/src/components/checkout/SizePicker.tsx:18-31,65-107`, `client/src/components/checkout/CheckoutCoupons.tsx:73-79,113-116`, `client/src/components/PaymentSummary.tsx:43-76`, `client/src/pages/CustomerOrders.tsx:51-87`, `client/src/pages/CustomerOrderDetail.tsx:215-230`, `client/src/pages/TrackOrder.tsx:118-160`, `client/src/pages/CustomerProfile.tsx:95-116`

**Reproduce** — Switch to Hindi or Urdu and continue from product selection into size, brief and payment. English controls and errors reappear. Account, tracking and sign-in prompts use English text and the back arrow has fixed direction.

**Change** — Share language keys for fields, status, sign-in, approval, validation and retry messages. Mirror directional icons and physical offsets in RTL. Isolate order IDs, money and dates and use auto direction for mixed input. Preserve server enum values.

**Done when** — The complete journey including invalid inputs, quote refresh, sign-in, tracking, proof, payment failure and reorder has reviewed labels in all locales. Numeric codes and punctuation remain ordered at narrow widths.

#### H20 Increase small menu text contrast

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h20-increase-small-menu-text-contrast)

**Evidence** — `client/src/components/layout/Navbar.tsx:347-357,374`

**Reproduce** — Open the mobile menu. The 11 px section labels use #8c7f72 on #fbf8f2, approximately 3.67 to 1 at full opacity, below 4.5 to 1 for normal text.

**Change** — Choose a darker shared foreground with measured contrast for the actual background. Verify nearby timestamps and hover, pressed and focus states on their own backgrounds.

**Done when** — Normal text reaches 4.5 to 1 and essential non-text controls reach 3 to 1 in each tested state. Record the color pairs.

#### H21 Keep mobile navigation reachable at low height

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/storefront-experience/spec.md#requirement-h21-keep-mobile-navigation-reachable-at-low-height)

**Evidence** — `client/src/components/layout/Navbar.tsx:67-90,188-190,325-359,423-452`, `client/src/index.css:393-425`

**Reproduce** — Open the sticky header menu on a short landscape viewport or zoomed view. The dropdown has no viewport height bound or internal scroll. Escape only handles the notification panel. Lower actions can sit beyond the visible area.

**Change** — Use a height-bounded, scrollable disclosure with logical insets. Close on Escape and route change, restore focus to the trigger on dismissal and prevent competing overlays. Keep ordinary disclosure tab behavior.

**Done when** — At 568 × 320 and 200% zoom every action can be reached with touch and keyboard. Escape closes the active layer once and restores visible focus without a trap.

#### N08 Localize order status messages

**P2 Medium · I18N/RTL** · [Acceptance scenario](specs/customer-communications/spec.md#requirement-n08-localize-order-status-messages)

**Evidence** — `client/src/components/admin/OrderActions.tsx:54-78`, `client/src/lib/studio.ts:47-63`, `client/src/lib/whatsapp.js:7-11`

**Reproduce** — Choosing Urdu changes the admin message labels while stateLabel still inserts English “Advance due”. The customer helper uses English text regardless of the language selector.

**Change** — Share a language-aware state and message formatter, including unknown status fallback, amounts, dates, isolated identifiers and optional links. Keep machine values stable.

**Done when** — Decoded English, Hindi and Urdu messages contain the appropriate translated state and intact order reference with and without a link.

#### O08 Preserve complete saved addresses

**P2 Medium · UI/UX** · [Acceptance scenario](specs/print-checkout/spec.md#requirement-o08-preserve-complete-saved-addresses)

**Evidence** — `server/src/controllers/customerController.ts:31-67`, `server/src/models/Customer.ts:30-41`, `client/src/pages/CustomerProfile.tsx:333-341,389-407,507-530`

**Reproduce** — A 181-character first street line accepted by the API loses the last character on save. A trailing unit identifier can vanish while the account still receives 201.

**Change** — Use one bounded address schema and field errors in profile and checkout. Trim only surrounding whitespace, normalize phone and postal fields by supported region, reject oversized data before modifying defaults and preserve the draft.

**Done when** — Boundary-length addresses round-trip in each script. Overlong, invalid and whitespace-only entries show targeted errors, leave defaults unchanged and create no address.

#### W10 Confirm changes that remove live choices

**P2 Medium · UI/UX** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w10-confirm-changes-that-remove-live-choices)

**Evidence** — `client/src/components/admin/PrintManagement.tsx:436-441,796-810`, `client/src/components/admin/VariantEditor.tsx:436-444,477-490`, `client/src/pages/admin/AdminSettings.tsx:953-965`

**Reproduce** — A single activation toggle can hide a live template or coupon immediately. The nearby automatic-save notice sits above an editor with a separate Save product options button. Tier and option removal already have confirmations.

**Change** — Show the saving mode per panel. Confirm deactivation by name with affected choices, especially the last usable template. Disable repeated submissions and announce success, rejection and conflicts. Preserve entered manual drafts.

**Done when** — Cancel produces no mutation. Confirm sends one versioned change. Last-template consequences are visible before confirmation and failed saves retain the previous active state and draft.

#### W12 Make proof inputs and submitted text accessible

**P2 Medium · A11Y (WCAG)** · [Acceptance scenario](specs/studio-operations/spec.md#requirement-w12-make-proof-inputs-and-submitted-text-accessible)

**Evidence** — `client/src/pages/admin/EnquiryDetail.tsx:112-124,183-201`, `client/src/components/ArtworkPreview.tsx:63-98`

**Reproduce** — The overflow region caps submitted text at 400 px with no explicit tab stop or interactive child. On browsers without automatic scroll-region focus it cannot be scrolled from the keyboard. Separate file and notes labels have no control IDs.

**Change** — Name and focus the scroll region when it overflows, add a visible outline and associate real labels and errors with the input and textarea. Expose progress and completion without moving focus unexpectedly.

**Done when** — Tab, Page Down and Tab reach, scroll and leave long content. Accessible names match both visible labels and file rejection is announced. Short content adds no redundant tab stop.

### P3 Low

#### I03 Distinguish liveness from deployment readiness

**P3 Low · INFRA/DEV-PROD** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i03-distinguish-liveness-from-deployment-readiness)

**Evidence** — `.github/workflows/keep-alive.yml:12-17`, `server/src/server.ts:131-142`, `.github/workflows/deploy.yml:39-45,121-126`

**Reproduce** — With a disconnected database the scheduled Render ping still receives 200 on /api/health. The deployment gate uses /api/v1/health and sees 503. The hardcoded host can differ from the active deployment.

**Change** — Keep a named liveness ping only for an active host and use a configured readiness probe with timeout and alert for the production API. Record which deployments use each check.

**Done when** — A simulated lost database leaves liveness green and readiness red. The deployment check blocks, the operator is notified and a stale host receives no scheduled traffic.

#### I04 Make worker diagnostics comparable

**P3 Low · INFRA/DEV-PROD** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i04-make-worker-diagnostics-comparable)

**Evidence** — `server/src/server.ts:47-73,153-209`, `server/src/services/mail.ts:23-27`, `server/src/config/db.ts:4-11`

**Reproduce** — Requests have production JSON timing but a failed email pass only prints a tag. A slow pass skipped by the local guard produces no duration or skip signal. Database and mail use separate console formats.

**Change** — After A01, use one structured event schema for worker name, duration, counts, skipped runs, oldest backlog age and stable failure codes. Retain readable redacted development logs and rate-limit repeated notices.

**Done when** — A slow pass, empty pass, retry and failed pass are distinguishable in captured production logs without secrets or recipient data. Development shows one sanitized line per event.

#### I05 Remove verified unused starter code

**P3 Low · BUG** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i05-remove-verified-unused-starter-code)

**Evidence** — `client/src/App.css:1-27`, `client/src/main.tsx:1-9`, `server/src/routes/authRoutes.ts:1-11,68-81`

**Reproduce** — The tracked starter stylesheet still defines counter and Vite hero rules. No tracked entry imports it. The auth router imports AppError without a use. The current checks allow both to survive.

**Change** — Recheck module and stylesheet references in client, SSR, tests and docs. Remove the unreferenced starter sheet and unused import. Retain deliberately exported components and test fixtures.

**Done when** — Search shows no remaining imports of the deleted stylesheet. Type checks, lint, client build, SSR rendering and auth tests pass with unchanged appearance.

#### I06 Document upload limits at each layer

**P3 Low · INFRA/DEV-PROD** · [Acceptance scenario](specs/service-operations/spec.md#requirement-i06-document-upload-limits-at-each-layer)

**Evidence** — `docs/DEPLOYMENT_GUIDE.md:39`, `nginx.conf:30`, `server/src/config/cloudinary.ts:19-32`, `server/src/routes/orderRoutes.ts:17-28`

**Reproduce** — The guide describes a 20 MB proxy ceiling. The actual Nginx directive is 102M per request. Two accepted 15 MiB private attachments exceed the documented ceiling while public images have a separate 10 MiB cap.

**Change** — Document binary units, per-file and count limits by route, aggregate multipart overhead and the effective lowest proxy or platform ceiling. Align the guide with the deployed topology and explain 413 handling.

**Done when** — The guide predicts one and five private-file requests, public-image limits and aggregate rejection correctly. Proxy and application errors both give actionable feedback.
