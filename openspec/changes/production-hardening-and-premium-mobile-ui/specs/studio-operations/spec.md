# Studio operations

## Purpose
Help studio staff manage payment, physical inventory, printing and delivery without losing conflicting payment events.

## ADDED Requirements

### Requirement: Concurrent settlement
The system SHALL serialize competing settlement and stock operations per order and keep a durable record of payment conflicts.

#### Scenario: Payment is captured after an unsuccessful attempt
- **WHEN** a valid capture for a payable order follows a failed payment attempt
- **THEN** the order advances once even if multiple provider notifications arrive

#### Scenario: Stock hold expires
- **WHEN** a payment is captured after the hold expires
- **THEN** the stock is released and the capture goes to staff review

#### Scenario: Paid cancellation before printing
- **WHEN** staff accept a paid cancellation request
- **THEN** stock and coupon commitments are released and the order remains pending refund until the provider confirms the full amount

### Requirement: Production and recovery
Staff SHALL be able to search paginated queues and resolve blocked work without editing the database.

#### Scenario: Repeated delivery failures
- **WHEN** an email or reservation release exhausts retries
- **THEN** staff can see the failed job and schedule another attempt

#### Scenario: Ready for handover
- **WHEN** printing and quality checks have finished
- **THEN** staff can complete collection or dispatch only after the full balance is settled
