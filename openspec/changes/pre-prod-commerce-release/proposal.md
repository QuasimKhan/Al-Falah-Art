# Proposal

## Why
The studio currently treats each purchase as a print job. Selling stocked accessories alongside printing needs independent fulfillment and a consistent price, review and reporting contract before launch.

## What Changes
- Bound free-tier workloads and support cold starts. Preserve verified Google identity, allowlisted admin roles, CSRF, idempotency, stock and settlement safeguards.
- Group item orders into carts. Add direct dispatch, honest offers, configurable processing fees and scheduled campaigns.
- Tie reviews and customer management to actual orders and activity. Add measured reports, a standalone credit page and a launch checklist.

## Capabilities

### New Capabilities
- `service-readiness` covers resource budgets, security and safe recovery.
- `cart-fulfillment` covers grouped item orders, proof gates and dispatch.
- `commerce-pricing` covers paise quotes, fees, receipts and reconciliation.
- `campaign-offers` covers automatic discounts, limits and display.
- `purchase-reviews` covers verified ratings and prompts.
- `business-insights` covers events, staff reports and user controls.
- `storefront-navigation` covers standalone profile, language and accessibility.

### Modified Capabilities
None. There are no archived baseline specs.

## Impact
React storefront, staff routes, SSR and deployment packaging, shared DTOs, Express middleware, Mongo indexes and migrations, Razorpay order/payment snapshots, inventory, worker scheduling and release tests. Historical receipts retain recorded prices.
