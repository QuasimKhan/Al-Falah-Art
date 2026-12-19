# Payment settlement

## Purpose

Give customers and staff one trustworthy balance even when payment confirmations are late, repeated or concurrent.

## ADDED Requirements

### Requirement: Immediate checkout verification
Both order and legacy checkout SHALL submit Razorpay checkout results to `POST /api/v1/payments/verify`. The server MUST authenticate the order context, verify the signature against the stored provider order and confirm capture, payment identity, currency and expected amount before posting funds.

#### Scenario: Provider has only authorized funds
- **WHEN** checkout succeeds with a valid signature but capture is outstanding
- **THEN** tracking shows verification in progress, credits nothing and reconciles without another charge

#### Scenario: Invalid verification
- **WHEN** a signature is wrong or a payment belongs to another checkout
- **THEN** the request fails without disclosing or changing an unrelated order

### Requirement: Exactly one settlement
The system SHALL credit each captured payment once across immediate verification, signed webhooks, reconciliation and retries. A provider order MUST have at most one accepted capture. Repeated counter payment references MUST have the same economic effect as one request.

#### Scenario: Simultaneous success messages
- **WHEN** verification, payment capture and order-paid notifications race with the same payment
- **THEN** only one receipt entry, stock confirmation, advance transition and set of confirmations result

#### Scenario: Additional or conflicting capture
- **WHEN** a different capture arrives for an already settled amount, wrong amount, expired hold or closed job
- **THEN** staff see one review item per payment ID and the original balance, stock and production state remain unchanged

### Requirement: Recoverable payment attempts
The system SHALL maintain at most one active checkout for the same obligation and allow immediate safe retry after failure, dismissal or expiry. An uncertain outcome MUST remain recoverable without duplicating the charge.

#### Scenario: Retry after failure or cancellation
- **WHEN** a customer closes checkout or a payment attempt fails on a payable order
- **THEN** retry resumes the usable provider order immediately or replaces it after confirming expiry, with no forced wait for the original timeout

#### Scenario: Late success meets another payment
- **WHEN** an older attempt succeeds after retry or concurrent counter collection
- **THEN** only funds matching the still-payable amount can settle and any excess is recorded for review without a negative balance

### Requirement: Persisted financial summary
The backend SHALL persist `amountPaid`, `balanceDue` and `paymentStatus` in sync with verified online and recorded offline receipts and verified reversals. Monetary fields use integer paise. Pending, failed or disputed unallocated captures MUST contribute zero. A zero balance on a payable order SHALL set `status` to `Payment Confirmed` without advancing production past required gates.

#### Scenario: Progressive payment
- **WHEN** a ₹2,000 order requiring ₹1,000 advance has received ₹0, ₹1,000, ₹1,500 and ₹2,000 in sequence
- **THEN** status reads Unpaid, Advance Paid, Partially Paid and Fully Paid respectively, with balances of ₹2,000, ₹1,000, ₹500 and ₹0

#### Scenario: Full payment before artwork approval
- **WHEN** the whole price is captured upfront or an active order totals zero
- **THEN** payment is confirmed, all payment prompts disappear and production still requires review and applicable proof approval

#### Scenario: Cancellation and refund
- **WHEN** an accepted cancellation or verified refund extinguishes the amount due
- **THEN** the cancellation or refund state takes precedence, no demand for payment returns and the original payment and reversal remain visible

### Requirement: Immediate consistent tracking
Both customer tracking surfaces and administrative order views SHALL display Total, Paid, Remaining, a payment badge and transaction history with time, method, reference, amount and outcome.

#### Scenario: No manual refresh
- **WHEN** verification commits on a customer's phone while an administrator views the order elsewhere
- **THEN** the customer view updates from the verified result and the connected admin view updates within five seconds, with automatic reconciliation on reconnect
