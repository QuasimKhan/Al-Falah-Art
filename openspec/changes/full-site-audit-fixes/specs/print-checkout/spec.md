# Print checkout

## Purpose

Bind reviewed quotes, design choices, uploads and forms to one customer order.

## ADDED Requirements

### Requirement: H19 Finish multilingual checkout and account states

All checkout, tracking and account states SHALL honor the selected language and reading direction, including validation and payment messages.

#### Scenario: Continue from a translated catalog
- **WHEN** a Hindi or Urdu reader orders a custom print, reviews an error and returns through account or tracking
- **THEN** The complete journey including invalid inputs, quote refresh, sign-in, tracking, proof, payment failure and reorder has reviewed labels in all locales. Numeric codes and punctuation remain ordered at narrow widths.

**Audit reference** — P2 Medium · I18N/RTL · `client/src/pages/Enquiry.tsx:437-469,805-835,887-909`, `client/src/components/checkout/PrintBrief.tsx:107-130`, `client/src/components/checkout/SizePicker.tsx:18-31,65-107`, `client/src/components/checkout/CheckoutCoupons.tsx:73-79,113-116`, `client/src/components/PaymentSummary.tsx:43-76`, `client/src/pages/CustomerOrders.tsx:51-87`, `client/src/pages/CustomerOrderDetail.tsx:215-230`, `client/src/pages/TrackOrder.tsx:118-160`, `client/src/pages/CustomerProfile.tsx:95-116`

### Requirement: O01 Recover ambiguous order submissions

An authenticated customer SHALL be able to recover an ambiguous submission without duplicating any order, file, stock or coupon effect.

#### Scenario: A response disappears after commit
- **WHEN** a buyer reloads and reselects the same artwork after a successful order response is lost
- **THEN** A lost response, remount and identical file retry produce one order, reservation and redemption. A changed body under the old key returns 409. Deliberate reorder uses a new key.

**Audit reference** — P0 Critical · BUG · `client/src/pages/Enquiry.tsx:199-200,364-404`, `server/src/controllers/orderController.ts:150-172,383-399,626-646`, `server/src/services/idempotency.ts:13-30`

### Requirement: O02 Bound coupon holds without tracked stock

Unpaid positive-advance orders SHALL have a finite redemption hold even without inventory. Release MUST respect unresolved debits.

#### Scenario: Untracked product uses the last coupon
- **WHEN** two customers compete for the final redemption and the successful customer abandons payment
- **THEN** With one redemption left only one concurrent submission succeeds. Abandonment eventually reopens it exactly once with and without stock. Settled or disputed jobs follow the payment decision.

**Audit reference** — P1 High · PAYMENT/MONEY · `server/src/controllers/orderController.ts:499-531,594-609`, `server/src/services/stockReservations.ts:20-34,134-155`, `server/src/services/orderLocks.ts:20-31`, `server/src/services/orderTransitions.ts:7-10`

### Requirement: O03 Validate custom answers where they are entered

Intake forms SHALL enforce the same field and type rules as submission and return the customer to the precise invalid step.

#### Scenario: Invalid and false answers
- **WHEN** a brief contains a too-short string, an explicit negative answer and an omitted required field
- **THEN** Text bounds, whitespace, numeric zero, false, missing values, leap days and removed select options give consistent inline results without losing valid inputs.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/components/forms/FormSchemaRenderer.js:14-46,66-68`, `client/src/components/checkout/PrintBrief.tsx:126-137`, `server/src/services/customFormSchema.ts:72-115`, `server/src/controllers/orderController.ts:288-292`, `client/src/pages/Enquiry.tsx:328-337,390-401`

### Requirement: O04 Prevent stale drafts and mismatched design choices

A fresh order SHALL be independent of previous selections. Only an explicit resume or a matching unexpired sign-in return may restore eligible choices.

#### Scenario: A buyer leaves mid-design
- **WHEN** a new enquiry opens after a previous job was abandoned at the design step
- **THEN** A fresh start cannot resume an abandoned or other account’s selection. Intent, quantity, coupon and sizing survive a valid callback. Disabled storage or obsolete choices return to editable step one with an explanation.

**Audit reference** — P1 High · BUG · `client/src/pages/Enquiry.tsx:46-74,131-179,264-290,318-326,948-963`, `client/src/lib/orderDraft.js:19-57`, `client/src/components/layout/Navbar.tsx:315-321,445-452`

### Requirement: O05 Keep modern and legacy intake consistent

New legacy intake SHALL enforce current availability and effective form rules and create a complete job once or leave no partial customer or files.

#### Scenario: Hidden category with an active product
- **WHEN** a legacy client submits an active base product after its category is hidden
- **THEN** Hidden or changed categories and over-limit quantities fail before side effects. A failed upload leaves no customer record. Identical retry creates one enquiry with the effective form and correct customer.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `server/src/controllers/enquiryController.ts:83-110,185-219,251-292`, `server/src/controllers/orderController.ts:207-218,278-290,401-420`, `server/src/services/stockReservations.ts:20-56`, `server/src/models/Enquiry.ts:69-88`

### Requirement: O06 Keep private order DTOs minimal

Customer lists, profile and detail SHALL disclose only the fields required by each authorized view. File access MUST remain separately scoped.

#### Scenario: Comparing customer projections
- **WHEN** an order with private artwork and pending communication is loaded through all three views
- **THEN** Serialized fixtures omit storage keys, request fingerprints and pending jobs. Owner detail can still request its own files. The list shows the same paid and remaining amounts as detail.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `server/src/controllers/orderController.ts:652-678,690-715`, `server/src/controllers/customerController.ts:14-24,125-150`, `server/src/models/Order.ts:161-176,266-281`, `client/src/pages/CustomerOrders.tsx:102-135`

### Requirement: O07 Close the quote and submission contract gap

A modern order SHALL require an acknowledged current quote, reject incomplete pricing and compute every monetary value on the server.

#### Scenario: Price changed after a quote
- **WHEN** a client submits a base product without current price acknowledgement after an edit
- **THEN** An omitted or changed quote cannot commit and returns a reviewable current price. A real zero price still works. Unsupported keys are rejected or stripped and server totals always win.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `shared/print.d.ts:39-52,70-85`, `client/src/pages/Enquiry.tsx:339-363`, `server/src/controllers/orderController.ts:191-205,327-346`, `server/src/services/orderPricing.ts:61-68,143-164`

### Requirement: O08 Preserve complete saved addresses

Address saving SHALL preserve every accepted field and report invalid input before changing the address book.

#### Scenario: A unit number would be truncated
- **WHEN** the first address line contains 181 characters ending in a unit identifier
- **THEN** Boundary-length addresses round-trip in each script. Overlong, invalid and whitespace-only entries show targeted errors, leave defaults unchanged and create no address.

**Audit reference** — P2 Medium · UI/UX · `server/src/controllers/customerController.ts:31-67`, `server/src/models/Customer.ts:30-41`, `client/src/pages/CustomerProfile.tsx:333-341,389-407,507-530`
