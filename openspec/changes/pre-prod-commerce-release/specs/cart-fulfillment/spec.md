# Spec Delta

## Purpose

Enable the shop to sell ready goods and approved custom work in a single cart.

## ADDED Requirements

### Requirement: Independent jobs
Carts SHALL accept print, ready and mixed items. Each item SHALL retain its fulfillment type, inventory claim, order status and receipt.

#### Scenario: a mixed cart is confirmed
- **WHEN** a mixed cart is confirmed
- **THEN** ready goods can be packed before any print proof is approved and print cannot start without approval

### Requirement: Direct purchase
Staff SHALL configure type, SKU, dimensions, weight and stock. Ready items MUST omit design requirements, print controls, proofs and related notifications and show dispatch estimates.

#### Scenario: a ready product is added directly
- **WHEN** a ready product is added directly
- **THEN** the buyer can check out without uploading artwork

### Requirement: Atomic submission
Checkout SHALL validate authoritative quotes, stock, coupon and campaign limits together with submission identity.

#### Scenario: a cart is replayed or a reservation fails
- **WHEN** a cart is replayed or a reservation fails
- **THEN** no partial placement or duplicate debit is introduced
