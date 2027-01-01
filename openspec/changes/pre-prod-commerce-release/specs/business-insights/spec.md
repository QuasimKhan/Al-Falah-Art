# Spec Delta

## Purpose

Help staff understand buyer demand and manage customer relationships safely.

## ADDED Requirements

### Requirement: Privacy
Batched events SHALL use anonymous identifiers, optional authenticated identity, controlled event fields and raw retention of 90 days. Daily summaries MUST survive expiry.

#### Scenario: an event contains an extraneous secret
- **WHEN** an event contains an extraneous secret
- **THEN** it is rejected before persistence

### Requirement: Reports
Staff SHALL compare periods and inspect sales, fees, recovery, conversion, repeat orders, queues, product velocity, search demand and campaign returns with print and formula-safe CSV.

#### Scenario: a report includes a formula-like string
- **WHEN** a report includes a formula-like string
- **THEN** exported text cannot execute a spreadsheet formula

### Requirement: Account control
Staff SHALL segment users, inspect orders, payments, reviews, addresses, activity and contact shortcuts, manage internal notes and assistance, revoke sessions and retain an append-only audit.

#### Scenario: a user attempts to suspend themselves or the final administrator
- **WHEN** a user attempts to suspend themselves or the final administrator
- **THEN** the action is rejected
