# Proposal

## Why

A customer could lose a submission, encounter an unusable proof stage or pay after the last available stock was released. Staff needed a clear way to find and resolve such orders. The storefront and release checks also missed failures between server rendering and the browser.

## What Changes

- Guide customers from a searchable mobile catalog through print selection, design, contact and review.
- Make order creation and settlement safe to retry. Preserve evidence of conflicting captures and support cancellation and artwork correction before production.
- Give staff work queues, fulfillment forms, private file access, inventory history and recovery actions.
- Verify the production renderer, client assets and order lifecycle on every pull request.

## Capabilities

### New Capabilities

- `print-checkout` covers configuration, customer submissions and proof decisions.
- `studio-operations` covers production queues, inventory, payment reconciliation and recovery.

### Modified Capabilities

The local spec root has no published capabilities.

## Impact

Both production images build from repository context. API and client ship together. The order schema gains new states, event data and a settlement revision. Deploy on a transaction-capable MongoDB replica set. Staff use the provider dashboard for actual refunds.
