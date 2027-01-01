# Spec Delta

## Purpose

Give buyers and staff one reproducible statement of discounts, charges and payment obligations.

## ADDED Requirements

### Requirement: Offers
Prices MUST be integer paise. Cards, variants, checkout and receipts SHALL show only valid savings, retain prior price and support localized labels without false urgency.

#### Scenario: a selected tier meets or exceeds its reference price
- **WHEN** a selected tier meets or exceeds its reference price
- **THEN** no crossed out price or savings appears

### Requirement: Processing fees
Staff SHALL configure absorption, additive, gross-up, flat and hybrid fees with GST, caps, online-only and installment behavior. Buyers MUST see charges before payment.

#### Scenario: a 200 bps fee with 1800 bps GST applies additively to 10000 paise
- **WHEN** a 200 bps fee with 1800 bps GST applies additively to 10000 paise
- **THEN** the total is 10236 paise before any optional bounds

### Requirement: Settlement
Order and payment snapshots SHALL reconcile to charge, refund policy and reports, ignoring submitted prices.

#### Scenario: a webhook amount differs from the authorized installment
- **WHEN** a webhook amount differs from the authorized installment
- **THEN** settlement does not progress
