# Print checkout

## Purpose
Help customers configure custom printing and confirm a specific design before production.

## ADDED Requirements

### Requirement: Mobile ordering
The storefront SHALL show product pricing and stock, collect design details and contact information, and show a review step before submitting an order.

#### Scenario: Customer retries an unchanged submission
- **WHEN** the browser retries a submitted order with the same key and details
- **THEN** the API returns the original order and applies stock and coupon commitments once

#### Scenario: A configured product has multiple variants
- **WHEN** the selected variant is unavailable
- **THEN** the order is rejected without reserving another variant

#### Scenario: Server rendering a filtered catalog
- **WHEN** the customer visits a catalog search URL directly
- **THEN** the server and browser display the same page of matching products

### Requirement: Private design review
The system SHALL require a private proof to enter proof review and accept decisions only for the current pending version.

#### Scenario: Studio requests corrected artwork
- **WHEN** the customer uploads a correction to a returned order
- **THEN** the studio can inspect the original and replacement files and review the order again

#### Scenario: Approval of an old proof
- **WHEN** a customer attempts to approve a superseded version
- **THEN** production remains blocked
