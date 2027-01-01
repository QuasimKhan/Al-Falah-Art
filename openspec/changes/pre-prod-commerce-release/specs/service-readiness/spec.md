# Spec Delta

## Purpose

Keep checkout responsive and safe during cold starts, restarts and constrained hosting.

## ADDED Requirements

### Requirement: Safe retries
Both health paths SHALL expose database readiness without secrets. The storefront MUST bound and cancel GET retries, preserve pending writes and explain wake-up delays.

#### Scenario: a cold host times out during a payment
- **WHEN** a cold host times out during a payment
- **THEN** the payment is never automatically resubmitted and recovery checks its status

### Requirement: Resource limits
Uploads, database pools, pages, cache entries, rate limits and jobs SHALL use bounded resources. Draining processes MUST release leases or allow expiry.

#### Scenario: a worker tick arrives while the previous pass is running
- **WHEN** a worker tick arrives while the previous pass is running
- **THEN** the pass is skipped and restarts respect durable claims

### Requirement: Access control
Private operations SHALL check current identity, ownership or allowlisted staff, CSRF on browser writes, typed inputs, request budgets and no-store responses. Diagnostics MUST redact secrets.

#### Scenario: an unauthorized user changes another order ID
- **WHEN** an unauthorized user changes another order ID
- **THEN** the operation fails without disclosing order details
