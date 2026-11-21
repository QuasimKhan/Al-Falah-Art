# Spec Delta

## Purpose

Coordinates each print order from advance payment through design approval, production, delivery or pickup, and final balance settlement with a clear history for customers and staff.

## ADDED Requirements

### Requirement: Orders follow the defined fulfillment state machine
The system SHALL enforce the order states `PENDING_ADVANCE`, `DESIGNING`, `PROOF_SHARED`, `REVISION_REQUESTED`, `APPROVED_FOR_PRINT`, `PRINTING`, `READY_FOR_DISPATCH`, and `COMPLETED`, with transitions limited to valid customer or administrator actions and verified payment events.

#### Scenario: Order receives its advance
- **WHEN** the system verifies the required advance for a `PENDING_ADVANCE` order
- **THEN** the order transitions to `DESIGNING`

#### Scenario: Administrator starts a proof
- **WHEN** an administrator uploads the first proof for an order in `DESIGNING`
- **THEN** the system records the proof and transitions the order to `PROOF_SHARED`

#### Scenario: Order transition is invalid
- **WHEN** a customer or administrator attempts a transition not allowed from the current order state
- **THEN** the system rejects the action and leaves the order state unchanged

### Requirement: Advance and balance payments are verified
The system SHALL create payment requests for the configured advance and outstanding balance, and SHALL change payment or order state only after a valid, idempotently processed Razorpay verification event or an authorized offline payment record.

#### Scenario: Razorpay confirms an advance
- **WHEN** a valid Razorpay event confirms a pending advance payment
- **THEN** the system records the payment once and advances the order to `DESIGNING`

#### Scenario: Duplicate payment event arrives
- **WHEN** the system receives the same verified payment event more than once
- **THEN** it does not duplicate the payment record or advance the order again

#### Scenario: Administrator records an in-shop payment
- **WHEN** an authorized administrator records the customer's pickup balance as paid at the shop
- **THEN** the system records the amount, method, time, and administrator and updates the outstanding balance

### Requirement: Customers can review versioned proofs and request changes
The system SHALL preserve each uploaded proof version and let the customer either approve it for print or request changes with a written comment.

#### Scenario: Administrator shares a revised proof
- **WHEN** an administrator uploads a new proof version after requested changes
- **THEN** the order displays the new version and returns to `PROOF_SHARED`

#### Scenario: Customer requests a revision
- **WHEN** a customer requests changes to the current shared proof with a comment
- **THEN** the system records the comment and transitions the order to `REVISION_REQUESTED`

#### Scenario: Customer approves a proof
- **WHEN** a customer approves the current shared proof
- **THEN** the system records the approval and transitions the order to `APPROVED_FOR_PRINT`

### Requirement: Approved orders can enter production
The system SHALL allow an authorized administrator to move an approved order into printing and mark it ready for dispatch or pickup.

#### Scenario: Administrator starts printing
- **WHEN** an administrator moves an `APPROVED_FOR_PRINT` order into production
- **THEN** the order transitions to `PRINTING`

#### Scenario: Administrator marks work ready
- **WHEN** an administrator marks a `PRINTING` order ready
- **THEN** the order transitions to `READY_FOR_DISPATCH`

### Requirement: Pickup orders complete after collection and balance settlement
The system SHALL support online or in-shop recording of the remaining balance for pickup orders and SHALL complete the order only after collection and required payment are recorded.

#### Scenario: Customer collects and pays at the shop
- **WHEN** an administrator records pickup and the outstanding balance is settled
- **THEN** the order transitions to `COMPLETED`

### Requirement: Courier orders require balance settlement before dispatch
The system SHALL calculate delivery charges using the configured flat or weight-based rule, require the balance and delivery amount to be settled before dispatch, and retain courier tracking details for the customer.

#### Scenario: Courier order is ready to dispatch
- **WHEN** a courier order reaches `READY_FOR_DISPATCH` with an unpaid balance or delivery charge
- **THEN** the system prevents dispatch until payment is verified

#### Scenario: Administrator adds courier details
- **WHEN** an administrator records courier tracking information for a paid order
- **THEN** the system displays those details in the customer's order view

### Requirement: Administrators can manage the order queue
The system SHALL let administrators view orders by state, inspect customer revision comments and payment status, and perform valid state actions from the order dashboard.

#### Scenario: Administrator filters orders
- **WHEN** an administrator selects an order state filter
- **THEN** the dashboard shows matching orders and their next required action
