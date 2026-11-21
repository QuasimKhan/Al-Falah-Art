# Design

## Context

See `proposal.md` and the capability contracts under `specs/` for the intended behavior. The existing client is a React/Vite single-page app using React Router, TanStack Query, Zustand, and React Hook Form. The Express/Mongoose server already has catalog, enquiry, admin-cookie, Cloudinary, and Razorpay modules. `Enquiry` currently holds one product, submitted content, a price snapshot, and a tracking token; `Payment` points to an enquiry. Admin login currently issues a JWT cookie without checking the submitted password. There are no existing capability specs or migration tooling.

## Goals / Non-Goals

**Goals:**

- Add the requested customer and owner workflows in modules that can be introduced incrementally into the current client and API.
- Keep the existing MongoDB records and tracking URLs readable during migration.
- Make payment, role checks, price snapshots, and order transitions authoritative on the server.
- Serve public product content in a way crawlers can read while preserving the TypeScript, React, and Vite toolchain.

**Non-Goals:**

- A general shopping cart or multi-product checkout; one order remains one print job, consistent with the current enquiry model.
- Automated WhatsApp sending, courier booking integrations, or direct CorelDRAW/InPage integration.
- Automatic translation of customer copy or a full translation of every interface label. Customers can compose and review content in the requested scripts.
- Replacing MongoDB or Razorpay.

## Decisions

### Keep Vite and add server rendering for public routes

Use React Router's Vite framework/server-rendering mode for public catalog routes, with route loaders and metadata generated from catalog data. Keep authenticated account and admin views on the same app shell. This keeps the requested React/Vite stack and makes current product details available to crawlers. A pure client-rendered SPA with metadata tags was considered but would not reliably expose dynamic product content to crawlers; build-time prerendering was considered but would leave CMS edits stale until another frontend build.

Keep TypeScript, Tailwind, and the existing shadcn-style primitives. Add Framer Motion for restrained transitions. Replace the default blue/gray starter styling with the requested ivory/charcoal palette and burgundy/gold accents. Load Noto Nastaliq Urdu and Noto Sans Devanagari for content fields, and set direction per field rather than setting the whole page to RTL.

### Use Google OAuth for identity and a server-issued cookie for app sessions

Use Passport's Google OAuth flow to verify Google identity, identify users by Google's stable subject, and issue the application's signed JWT in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie after callback. Use a short-lived server-side session only for OAuth state, then destroy it after issuing the app cookie. Never store Google access tokens or application JWTs in browser local storage. Protect cookie-authenticated mutations with origin checks and a CSRF token.

Create a `User` record for each verified Google identity. Customer access is the default role. Admin authorization is decided on the server from a normalized, verified email allowlist; the first owner email is supplied through `ADMIN_EMAIL_ALLOWLIST`, and an authorized owner can manage additional admin emails in the dashboard. A client-supplied role or Google profile claim cannot grant admin access. Keep OAuth callback URLs and cookie settings environment-specific for local and HTTPS production origins.

### Use explicit commerce records and immutable order snapshots

Use MongoDB documents with these responsibilities:

| Record | Main fields and constraints |
| --- | --- |
| `User` | `googleSubject` (unique), normalized verified `email` (unique), display name, role, active flag, timestamps. No password hash. |
| `Customer` | Existing contact record extended with optional unique `userId`, phone, email, and address list. Existing unlinked records remain valid. |
| `Category` | Name, slug, active flag, localized descriptions, and a versioned `formSchema` made from a fixed allowlist of field types and validation rules. |
| `Product` | Category, slug, localized content, plain-language size labels, optional shipping weight, active/hidden state, and embedded `pricingSlabs`. |
| `PricingSlab` | Embedded product subdocument `{ minQty, maxQty, unitPricePaise }`; keeping slabs with their product makes edits and product snapshots atomic. |
| `DesignSample` | Product/category reference, title, image asset, description, tags, and active flag. |
| `Coupon` | Normalized unique code, percentage or fixed discount, minimum subtotal in paise, validity interval, active flag, and optional use limits. |
| `SiteSettings` | Singleton for hero/offer banners, advance percentage, flat or weight-based delivery charge rules, shop contact, and bootstrap-managed admin settings. Secrets such as OAuth and SMTP credentials remain environment secrets. |
| `Order` | Customer references, public order number, tracking token for legacy-compatible sharing, product and form-schema snapshots, quantity, delivery data, attachments, price snapshot, state, and state history. |
| `Proof` | Order reference, monotonically increasing version, private asset metadata, admin note, customer decision/comment, actor, and timestamps. |
| `Payment` | Order reference for new orders or enquiry reference for legacy payments, unique Razorpay order/payment identifiers, amount in paise, installment purpose, method, status, and actor metadata for offline entries. |
| `Notification` | Recipient user, order, event type, readable message, created time, and optional `readAt`; indexed by recipient and creation time. |

Pricing and payments use integer paise in persistence and API payloads; the UI formats INR values for display. The current product slabs and rupee-denominated enquiry snapshots are converted with explicit rounding during migration. A saved order copies product name, slab price, form-schema version, entered content, coupon result, delivery calculation mode, and delivery terms so later catalog edits cannot rewrite an existing order. Product shipping weight is required only when the administrator selects weight-based delivery.

The form engine accepts only supported field types (text, multiline text, select, date/time, toggle, address, and file reference) and declarative limits. It does not execute administrator-provided code. Wedding cards get a curated field set for event type, groom details, the conditional bride-name rule, event logistics, program schedule, RSVP, and relatives. Other category forms use the same renderer. File references use signed server-side Cloudinary uploads and authorized, time-limited access to proofs.

### Treat order transitions and payment settlement as server-side domain operations

Keep one canonical `Order` state and an append-only state history. The allowed path is:

```text
PENDING_ADVANCE --> DESIGNING --> PROOF_SHARED
                                  |          |
                                  |          +--> APPROVED_FOR_PRINT --> PRINTING
                                  |                                      |
                                  +--> REVISION_REQUESTED --> DESIGNING  v
                                                           READY_FOR_DISPATCH
                                                              |
                                                              v
                                                         COMPLETED
```

Every transition goes through one domain service that checks the current state, actor, required payment, and action data before writing the new state and history entry. Revisions create another `Proof` version; customers comment on the version they reviewed. Pickup can settle the remaining balance online or through an administrator-recorded shop payment. Courier orders cannot be dispatched until the balance and delivery charge are settled; tracking details remain visible while delivery is in progress, and an administrator records completion after collection or delivery confirmation.

Razorpay amounts are derived from the stored order snapshot and sent in paise. The webhook endpoint receives the raw body, validates HMAC, deduplicates provider event/payment IDs, and settles the payment and order transition in a MongoDB transaction. Local Compose MongoDB runs as a single-node replica set so transaction behavior matches MongoDB Atlas. The browser checkout callback only refreshes the order; it never marks payment successful. Offline payment entries require an administrator and record method, amount, time, and actor.

### Keep the API versioned and make legacy tracking a compatibility path

Continue the `/api/v1` namespace and separate route handlers from domain services. The initial contract is:

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /api/v1/auth/google`, `GET /api/v1/auth/google/callback` | Public OAuth start/callback | Sign in with Google and establish the app cookie. |
| `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` | Signed-in user | Read identity/role and end the app session. |
| `GET /api/v1/catalog/categories`, `/products`, `/products/:slug`, `/samples`, `/offers` | Public | Discover active catalog and promotion data. |
| `POST /api/v1/pricing/estimate` | Public | Return a server-calculated estimate without creating an order. |
| `POST /api/v1/orders`, `GET /api/v1/orders/me`, `GET /api/v1/orders/:id` | Customer | Create and view the customer's account-bound orders. |
| `GET /api/v1/orders/track/:token` | Public token | Continue reading legacy enquiry tracking records. |
| `GET /api/v1/admin/orders?state=...`, `PATCH /api/v1/admin/orders/:id/state` | Allowlisted admin | Review the queue and request valid state transitions. |
| `POST /api/v1/admin/orders/:id/proofs`, `PATCH /api/v1/orders/:id/proofs/:proofId/decision` | Admin / owning customer | Share a proof or approve/request changes. |
| `POST /api/v1/orders/:id/payments`, `POST /api/v1/payments/webhook` | Customer / Razorpay | Create an advance or balance checkout and verify provider events. |
| `POST /api/v1/admin/orders/:id/payments/offline` | Allowlisted admin | Record an in-shop payment. |
| `/api/v1/admin/catalog/*`, `/api/v1/admin/coupons`, `/api/v1/admin/settings` | Allowlisted admin | Manage catalog, form definitions, coupons, banners, fees, and contact settings. |
| `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read` | Signed-in user | Poll and acknowledge in-app notifications. |
| `GET /api/v1/admin/customers`, `/api/v1/admin/metrics` | Allowlisted admin | Search customers and view operating metrics. |

Existing enquiry endpoints remain available for historical reads and existing tracking tokens. New submissions require Google authentication and create `Order` documents; no unauthenticated compatibility endpoint may bypass that rule. Validate request bodies at the route boundary, use consistent `{ success, data, message }` JSON envelopes, and use stable application error codes for client handling.

### Build the UI around role-specific routes and reusable domain components

Organize client code into `features/catalog`, `features/auth`, `features/orders`, `features/admin`, `features/customers`, and `features/notifications`, with shared layouts and accessible UI primitives. Use route loaders for public SEO content and TanStack Query for authenticated data that changes after payments or status transitions.

Public routes include a mobile-first home page, category/product pages, design gallery, offer banners, and order entry. The order form uses a versioned schema renderer with shared multilingual text inputs and direction controls, plus curated wedding and poster/pamphlet field groups. A selected gallery sample is carried into the order. Auth is requested when the customer proceeds to upload or submit, and a non-sensitive draft is retained during sign-in.

Customer routes include Google sign-in, order list/detail, proof review with approve or request-changes actions, balance checkout, delivery tracking, and a polled notification center. Admin routes include a state-filtered queue/Kanban, order and proof detail, catalog/pricing/form editor, banners/coupons/settings, customer directory, metrics, and an allowlist editor. WhatsApp links open the correct role-specific contact with a URL-encoded message for human review. Forms use React Hook Form and schema validation; all destructive or money-related actions confirm their result clearly.

### Deploy app containers separately from managed production data

Use multi-stage Docker builds for the SSR web app and API. Local Compose includes the app services and a single-node replica-set MongoDB for development. Production Compose runs the web, API, and Nginx services on EC2 and connects to MongoDB Atlas; production database files are not stored in an application container. Nginx serves HTTPS, routes `/` to the web renderer and `/api` to Express, and allows the documented 20 MB upload size. Certbot provisions and renews Let's Encrypt certificates. Secrets are injected from the EC2 environment or GitHub Actions secrets and are never copied into images.

The main-branch GitHub Actions workflow runs validation, builds tagged images, and deploys over SSH only after successful checks. Deployment keeps the prior image available for rollback and performs a health check before considering the release complete. The operator guide documents Google OAuth redirect URLs, Razorpay keys/webhook secret, SMTP, Cloudinary, Atlas network access, environment variables, EC2 security groups, DNS, TLS, and recovery steps.

## Risks / Trade-offs

- **OAuth misconfiguration can lock out the owner** → Seed the initial owner from `ADMIN_EMAIL_ALLOWLIST`, verify redirect and email settings during setup, and keep an explicit recovery procedure that does not add a public password login.
- **Cookie authentication can be exposed to cross-site request forgery** → Use secure same-site cookies, strict allowed origins, OAuth state validation, and CSRF protection for mutations.
- **Mongo transactions require a replica set** → Configure the local database as a single-node replica set and verify the production Atlas deployment supports transactions before enabling the workflow.
- **Legacy records do not have Google identities or new states** → Keep their tracking route and data readable, associate only by an exact verified email match, and leave ambiguous records unlinked for owner review.
- **SSR adds runtime and deployment complexity** → Keep public rendering within the existing Vite/React toolchain, add health checks, and separate SSR failures from API health reporting.
- **Cloudinary proof URLs could expose customer artwork** → Store proofs as restricted assets and issue time-limited signed delivery URLs only to the owning customer or an administrator.
- **Email delivery depends on an external SMTP account** → Queue email work outside the order-state transaction, retry transient failures, and show delivery errors to administrators without rolling back a valid order transition.

## Migration Plan

1. Take and verify a MongoDB backup. Add new collections and optional fields without deleting or renaming existing ones.
2. Normalize current category/product/sample records and convert configured rupee pricing to integer paise. Run a dry-run report before writing converted values.
3. Create the initial owner from the deployment allowlist. Link a legacy `Customer` to a Google account only when the verified normalized email matches exactly; do not link by phone alone. Leave unmatched records and their tracking tokens intact.
4. Keep `Enquiry` and its existing tracking route as a legacy read path. New authenticated submissions write to `Order`. Surface unresolved legacy enquiries in a separate admin queue until they are reviewed or completed.
5. Deploy API and client with the new flow behind a feature flag. Enable Google sign-in, payment webhooks, and the new order queue in staging first; reconcile sample payment events and rollback behavior.
6. Enable the new flow in production, monitor OAuth callbacks, payment reconciliation, uploads, and order-state errors, and remove the feature flag only after the owner validates the end-to-end flow.

Rollback disables new order creation and returns traffic to the prior client/API image. The additive collections and records remain untouched; the earlier release can continue reading legacy enquiries. Do not roll back by deleting new orders or payment records.

## Open Questions

- Which production domain and shop contact/address should appear in public pages and outbound messages?
- Which SMTP account/provider and sender identity will be configured for transactional email?
- Which Google email addresses should seed the initial owner allowlist, and which EC2 region/host will receive deployments?
