# Print checkout additions

## Purpose

Enable customers to order ready designs and custom work from a phone with clear pricing and delivery expectations.

## ADDED Requirements

### Requirement: Two storefront entry points
The hero SHALL offer “Browse Ready Designs & Order” and “Print Your Own Design / Custom Request”. The selected intent MUST survive navigation and sign-in for eligible products, with explicit alternatives if the product restricts artwork.

#### Scenario: Return from sign-in
- **WHEN** a customer starts a custom request, selects a product and signs in
- **THEN** the selected print, intent, quantity, delivery mode and compatible options resume without saving files or personal wording in browser storage

### Requirement: Purple Card ordering
Purple Card SHALL support both a studio design request from wedding details without an existing template and a finished artwork upload without duplicate wedding entry. A studio request MUST be identifiable on the saved job sheet. Template-only products MUST continue to enforce their restriction.

#### Scenario: Old link and viewing history
- **WHEN** the registered former slug `purple-shadi-card` is opened
- **THEN** the active Purple Card resolves to `purple-card` with its own price and form, while stale recent entries for unavailable products are ignored

#### Scenario: Design for me
- **WHEN** a customer submits the required wedding details for Purple Card with no templates available
- **THEN** review and submission succeed without a file and the studio sees a design request requiring a proof

#### Scenario: Ready file
- **WHEN** a customer switches to uploading a ready file
- **THEN** hidden wedding text is excluded, only validated files and applicable fields are submitted, and switching back excludes the files

### Requirement: Authoritative quote and delivery
The system SHALL calculate prices for preset and custom quantities, display unit price, delivery line, discounts, platform fee, total, advance and balance, and persist the accepted breakdown. All order and enquiry paths MUST apply the configured home-delivery charge and show “Shop Pickup: Free (₹0)” for pickup.

#### Scenario: Compare fulfillment modes
- **WHEN** a ₹2,000 subtotal with no discounts or fees switches from pickup to home delivery with ₹150 configured
- **THEN** checkout shows “Home Delivery (+₹150)”, a separate ₹150 line and ₹2,150 total, and tracking, staff views and receipts agree

#### Scenario: Stale estimate
- **WHEN** a product is hidden, a tier changes, a coupon expires or stock is exhausted after quoting
- **THEN** submission fails safely or requests explicit acceptance of the updated quote, preserving valid inputs and avoiding duplicate orders or commitments

### Requirement: Estimated fulfillment dates
Checkout SHALL display a calculated ready date using product processing days or the global fallback. Home delivery MUST add the configured delivery days. The order SHALL retain the promised ready date and any delivery date.

#### Scenario: Product override
- **WHEN** a 1 April order needs two processing days and three additional transit days
- **THEN** pickup shows 3 April and home delivery shows readiness on 3 April and delivery on 6 April, unchanged by later settings edits

### Requirement: Multilingual review
English, Hindi and Urdu inputs and previews SHALL preserve Unicode, line breaks and automatic text direction, with explicit direction controls where supported.

#### Scenario: Mixed-script design
- **WHEN** the customer submits Urdu names, Hindi venue details and an English address
- **THEN** the review, saved job, proof notes and customer record retain the supplied text and reading direction
