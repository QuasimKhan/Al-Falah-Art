# Design

## Context

React Query seeds pages from a Node renderer. The Express API owns prices and uses MongoDB transactions. Payment events can arrive concurrently or out of order. Uploads and payment provider calls can outlive the HTTP request.

## Goals / Non-Goals

Customers should see the next action, amount due and saved order status on a phone. Staff should see work requiring attention. Keep refunds under human control and leave live provider configuration to deployment.

## Decisions

- Separate the home product array from paginated catalog data. Use the same search, category and sort values in both renderers.
- Use ivory, burgundy and warm ink with a serif display face, flexible layout and a fixed mobile checkout action. Support Hindi, Urdu and English content and field direction. Persist only non-sensitive selections through sign-in. A reorder begins a fresh design brief.
- A client retry reuses a key and the server compares the request fingerprint. Stock and payment operations write the order first within the transaction. Perform external I/O outside retriable transactions.
- Preserve signed event IDs. A failed attempt leaves room for a later capture. Isolate excess and late captures for staff review. Verify the full provider refund before closing a refund.
- Derive notifications from durable state history and deduplicate deliveries by history position. Retry expired reservations independently. Surface exhausted email and stock jobs to staff.

## Risks / Trade-offs

An in-flight payment can arrive after expiry. Staff must review these captures. An interruption after an external upload can leave an orphaned asset. Verify signed delivery, payment events and email in staging with provider credentials. Take a database snapshot before deployment and reconcile orders in newly introduced states before reverting to older software.

## Mobile previews

Captured in Chrome at 390 × 844 using generated orders, a test account and a sample catalog. The storefront uses an illustrative invitation image and takes product images from the catalog.

[Storefront](previews/home.png) · [Urdu layout](previews/urdu.png) · [Review step](previews/review.png) · [Staff queues](previews/admin.png)
