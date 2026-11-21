# Tasks

## 1. Foundations and Google identity

- [x] 1.1 Add validated server configuration for Google OAuth, JWT cookies, CSRF, SMTP, Cloudinary, and admin bootstrap emails; verify configuration tests cover missing and malformed required values.
- [x] 1.2 Add the Google-backed `User` model, Passport OAuth callback, temporary OAuth state session, app-cookie issuance, logout, and server-side allowlist checks; verify auth tests cover success, invalid state, non-allowlisted admin, and ended sessions.
- [x] 1.3 Replace the current password login flow and protect all admin API routes and client routes by server-issued role; verify route tests show customers cannot call admin endpoints and unauthorized users cannot open admin pages.
- [x] 1.4 Add Google sign-in and account-state UI plus non-sensitive order-draft restoration; verify customer flow tests show browsing stays public and submission resumes after sign-in, and document OAuth local setup.

## 2. Domain records and legacy compatibility

- [x] 2.1 Add or evolve category, product, embedded pricing slab, optional shipping weight, design sample, coupon, and site settings models with indexes and validation; verify model tests cover active/hidden states, slab ranges, coupon constraints, flat/weight delivery rules, and singleton settings.
- [x] 2.2 Add customer account links, order, proof, payment, notification, and order-history records with paise-based money fields and immutable snapshots; verify model tests cover unique provider IDs, proof versions, and customer ownership.
- [x] 2.3 Implement a dry-run-first migration for current catalog prices and legacy customer/enquiry/payment records; verify fixture migrations preserve tracking tokens, report ambiguous links, and do not write in dry-run mode, then document backup and recovery steps.

## 3. Catalog and storefront content

- [x] 3.1 Implement public category, product, sample, pricing-slab, and offer APIs with stable slugs and crawlable metadata; verify API tests cover hidden products and public unauthenticated reads, and document the read contracts.
- [x] 3.2 Implement allowlisted admin APIs for category/product/sample CRUD, form definitions, banners, settings, and coupons; verify API tests cover authorization, validation failures, coupon eligibility, and saved content visibility.
- [x] 3.3 Build public catalog, product detail, gallery, offer banner, branded footer, and admin catalog/CMS screens; verify component and route tests cover product selection, availability changes, coupon messaging, footer contact/version metadata, and empty states.

## 4. Custom order intake and pricing

- [x] 4.1 Build the versioned form-schema renderer using an allowlist of field types and validation rules; verify tests render configured fields and confirm later schema edits do not mutate submitted snapshots.
- [x] 4.2 Add Urdu/Hindi/English inputs, per-field direction control, Noto fonts, wedding-card fields, and plain-language poster/pamphlet sizes; verify tests cover conditional bride fields, required wedding details, Unicode preservation, and RTL rendering.
- [x] 4.3 Add signed reference uploads and server-authoritative price estimation using slabs, coupons, delivery rules, and advance percentage; verify API tests reject invalid files and quantities and ignore client-submitted totals.
- [x] 4.4 Implement authenticated order creation with customer, product/form snapshots, price breakdown, and initial `PENDING_ADVANCE` state; verify order API tests cover valid submission, missing auth, unavailable products, and retained legacy enquiry reads.

## 5. Fulfillment, proofs, and payments

- [x] 5.1 Implement the centralized order transition service and state history for all allowed customer/admin actions; verify transition tests cover every allowed edge and reject invalid or unauthorized transitions.
- [x] 5.2 Implement Razorpay advance and balance checkout, raw-body webhook signature checks, deduplication, and transactional settlement; verify tests cover invalid signatures, duplicate events, and recovery-safe order/payment updates.
- [x] 5.3 Implement private proof storage, signed access, versioned uploads, customer approval, and revision comments; verify tests cover ownership, file access expiry, version ordering, and both customer decisions.
- [x] 5.4 Implement pickup completion, offline balance records, courier delivery charges, pre-dispatch settlement gates, tracking details, and completion recording; verify workflow tests cover each fulfillment path and document the admin steps.
- [x] 5.5 Build customer order pages and the admin status-filtered queue/Kanban with proof review and valid one-click actions; verify route tests refresh after state/payment changes and hide actions that are invalid for the current state.

## 6. Customer operations and communications

- [x] 6.1 Implement the customer directory, profile, saved addresses, order history, dues, settled spend, and monthly metrics; verify tests reconcile totals from verified payments and document metric definitions.
- [x] 6.2 Implement milestone event creation, polling/read state, and queued SMTP email delivery with retries; verify tests cover milestone recipients, unread/read behavior, missing email addresses, and SMTP failure without order rollback.
- [x] 6.3 Add customer/admin WhatsApp deep links with encoded order messages; verify URL tests cover contact selection, special-character encoding, and no automatic message sending.

## 7. Public rendering and responsive visual system

- [x] 7.1 Move public catalog routes to React Router Vite server rendering with loader-backed metadata and canonical URLs; verify server-response tests contain product titles and summaries before client hydration.
- [x] 7.2 Apply the mobile-first ivory/charcoal and burgundy/gold design system, accessible motion, and responsive navigation across public, customer, and admin layouts; verify responsive component checks cover phone-width forms, tables, and order status views.
- [x] 7.3 Add route-level error, loading, and not-found handling for public and authenticated pages; verify navigation tests cover unavailable API, missing product, expired legacy token, and unauthorized session behavior.

## 8. Deployment and operator documentation

- [x] 8.1 Add multi-stage web/API Dockerfiles and local Compose with a single-node MongoDB replica set; verify a clean local startup reaches versioned API health and a sample transaction can commit.
- [x] 8.2 Add production Compose, Nginx `/` and `/api` routing, HTTPS/Certbot instructions, and the 20 MB upload limit; verify Nginx config checks and staging upload probes pass.
- [x] 8.3 Add the main-branch GitHub Actions workflow for validation, image build, SSH deployment, health checks, and rollback; verify workflow syntax and a staging deployment failure does not replace the active image.
- [x] 8.4 Set client/server package metadata to SemVer `1.0.0` and write the architecture README, `.env.example`, and beginner deployment guide for EC2, Atlas, Google OAuth, Razorpay, Cloudinary, SMTP, DNS, TLS, and secrets; verify package, API health, and UI versions agree and an operator can follow the steps in a clean staging environment.

## 9. End-to-end release readiness

- [ ] 9.1 Run end-to-end scenarios for public browsing, Google sign-in, multilingual order creation, advance payment, proof revision, approval, balance settlement, and pickup/courier completion; verify each state and payment record matches the expected journey.
- [ ] 9.2 Complete a production-like rollout rehearsal with backup, migration dry run, feature-flag enablement, health checks, and rollback; verify legacy tracking remains readable and no existing enquiry or payment record is lost.
