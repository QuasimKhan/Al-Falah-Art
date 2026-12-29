## Purpose
Keep interrupted customer and staff actions recoverable and scoped to their intended record.

## ADDED Requirements
### Requirement: Recoverable actions
The system SHALL isolate drafts by target, prevent conflicting proof decisions and never queue offline writes for surprise replay.
#### Scenario: Interrupted checkout or offline submit
- **WHEN** the provider stops responding or a user submits while offline
- **THEN** the interface recovers without authorizing another debit or replaying an offline action
#### Scenario: Changing context
- **WHEN** a user switches product, variant, order or proof
- **THEN** another target cannot inherit the previous instructions or files
#### Scenario: Slow read
- **WHEN** an earlier read returns after a successful change
- **THEN** the next refresh obtains current data
### Requirement: Bounded recovery
Polling and recovery work SHALL distinguish permanent failures from transient failures and avoid starving subsequent records.
#### Scenario: Failed records
- **WHEN** the first page is exhausted or stale
- **THEN** more mail jobs and due reservations remain accessible without releasing stock automatically on inconsistent orders
