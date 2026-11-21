# Proposal

## Why

Al-Falah Art’s current app supports a basic enquiry, proof upload, and advance payment path, but it lacks customer accounts, a complete order lifecycle, and the tools the owner needs to manage the catalog and daily operations. This change turns that prototype into a mobile-first platform for multilingual custom print orders while retaining existing enquiry and tracking behavior during the transition.

## What Changes

- Add Google OAuth for customers and admins. Restrict admin features to Google accounts on an owner-managed allowlist; customers can browse without signing in and must sign in before submitting an order.
- Provide a public, searchable print catalog with plain-language product sizes, quantity pricing, design samples, offer banners, crawlable product metadata, and a branded footer. Add no-code admin tools for products, pricing slabs, category-specific form definitions, site highlights, and coupons.
- Support custom order forms for wedding cards, posters, pamphlets, and other admin-configured print categories. Accept Urdu, Hindi, and English content, explicit text direction, and reference uploads.
- Define a persisted order lifecycle covering advance payment, design work, proof sharing, revisions, print approval, production, pickup or courier delivery, balance settlement, and completion. Keep payment state tied to verified Razorpay events.
- Add customer and admin order views, proof revision history, customer records and order history, operational metrics, in-app notifications, transactional email, and pre-filled WhatsApp links.
- Prepare containerized local and production deployment, Nginx routing and upload limits, an EC2 deployment workflow, SemVer `1.0.0` package/UI/API metadata, environment templates, health reporting, and beginner-friendly setup and deployment documentation.
- Preserve existing enquiries and tracking links through additive schema and API evolution; do not discard historical order data as part of migration.

## Capabilities

### New Capabilities

- `customer-admin-access`: Google sign-in, customer identity, and allowlisted admin authorization.
- `print-catalog`: public catalog discovery and admin-managed products, samples, pricing slabs, categories, and configurable print-form definitions.
- `storefront-content`: editable hero and offer banners, active promotions, and coupon rules.
- `custom-order-intake`: multilingual, category-specific order forms, reference uploads, and validated order submission.
- `order-fulfillment`: order states, advance and balance payments, proofs and revisions, production, pickup, delivery, and completion.
- `customer-operations`: customer directory, order history, balances, and summary analytics.
- `order-communications`: in-app and email milestone notifications and WhatsApp deep links.
- `production-deployment`: container, reverse-proxy, CI/CD, environment, and deployment documentation requirements.

### Modified Capabilities

None. The project has no existing OpenSpec capability specs.

## Impact

- Extends `client/src` public, customer, and admin pages; the current React/Vite single-page app remains the frontend baseline.
- Evolves `server/src` auth, catalog, enquiry, payment, and model layers; adds services and routes for accounts, orders, CMS, notifications, and admin operations.
- Adds Google OAuth configuration, an admin allowlist, SMTP configuration, order/payment migrations, and operational environment variables. Existing JWT-cookie admin login must be replaced, and all admin endpoints must enforce allowlist-backed authorization.
- Adds Docker and Compose files, Nginx configuration, GitHub Actions deployment workflow, and `docs/` guides.
- The public catalog needs SEO metadata and a crawlable rendering strategy; the implementation plan must account for the current Vite SPA rather than assuming Vite alone provides server rendering.
