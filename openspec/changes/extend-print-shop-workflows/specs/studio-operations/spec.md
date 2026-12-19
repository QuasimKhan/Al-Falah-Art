# Studio operations additions

## Purpose

Help staff identify orders needing action, communicate accurate promises and protect completed production records.

## ADDED Requirements

### Requirement: Mobile order management
The admin order view SHALL support search across paginated results, quick production and payment filters, clear badges, amount due, item configuration, delivery line, current ETA and actions appropriate to the order. Destructive actions MUST show a confirmation identifying the job and consequences.

#### Scenario: Filter unpaid balances
- **WHEN** a staff member filters by Partially Paid and searches by phone on a small screen
- **THEN** matching jobs include total, paid, remaining and transaction history without requiring horizontal scrolling to act

#### Scenario: Closed or stale job
- **WHEN** staff try to change a cancelled or completed job, skip proof approval, or submit a transition from an outdated screen
- **THEN** the system rejects the change and returns current permitted actions, with no duplicated stock movement or history entry

### Requirement: Adjust a promised date
Authorized staff SHALL be able to change ready and delivery dates for an eligible job. The system MUST preserve the original dates, previous and new values, reason, actor and timestamp. Tracking and future communications MUST show the latest promise.

#### Scenario: A delivery delay
- **WHEN** staff revise the delivery date for an active courier order
- **THEN** the customer sees the new ETA and receives a dated update, while a delivery date before readiness is rejected

### Requirement: Contact the customer
Every order SHALL offer a WhatsApp draft, a phone link and a copy-tracking-link action when the relevant data exists. English, Hindi and Urdu drafts MUST include order reference, appropriate tracking link, current status, remaining balance and ETA.

#### Scenario: Staff prepare an Urdu message
- **WHEN** staff select Urdu and open WhatsApp
- **THEN** the encoded draft contains the correct customer's order details and awaits explicit send

#### Scenario: Contact unavailable
- **WHEN** a number is absent or the clipboard is unavailable
- **THEN** invalid actions are disabled with an explanation and a selectable tracking link remains available to authorized staff
