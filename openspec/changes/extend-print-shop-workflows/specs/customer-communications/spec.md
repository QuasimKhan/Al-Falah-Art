# Customer communications

## Purpose

Keep customers and staff informed about orders while giving customers independent control over promotional mail.

## ADDED Requirements

### Requirement: Transactional messages
The system SHALL queue responsive branded HTML email with a plain-text alternative for new orders and enquiries, proof sharing, revision requests, approvals, verified payments, production, ready for pickup or dispatch, shipment, ETA changes and completion. Messages MUST include appropriate tracking, preview or receipt links and use configured shop identity.

#### Scenario: Payment confirmation without a production change
- **WHEN** a balance payment is verified while an order remains ready for collection
- **THEN** the customer receives a single confirmation with paid and remaining amounts and receipt link, and the administrator receives one payment alert

#### Scenario: Submission through approval
- **WHEN** a customer submits a job, a designer uploads a proof and the customer approves it
- **THEN** the customer receives a summary with tracking, a protected preview link and an approval update, while authorized administrators receive submission and approval alerts

### Requirement: Independent delivery
Brevo delivery SHALL occur outside order requests. Failures, missing configuration and absent addresses MUST leave orders, proofs and payments committed. Staff SHALL see blocked or failed jobs and be able to retry recoverable deliveries.

#### Scenario: Provider interrupted
- **WHEN** credentials are absent, the provider times out or a worker restarts
- **THEN** checkout and approval remain available, attempts are recorded without credentials or private links, and confirmed deliveries are excluded from replay

### Requirement: Consent-based campaigns
Only administrators SHALL be able to draft, preview and explicitly confirm promotional campaigns. Only customers with affirmative email consent and a deliverable address SHALL be eligible. Missing consent defaults to opted out. Every promotion MUST include an unsubscribe action.

#### Scenario: Opt out before dispatch
- **WHEN** a customer withdraws consent after preview or Brevo reports a suppression
- **THEN** pending promotional sends for that address are excluded, repeat unsubscribe operations are safe and subsequent campaigns continue to exclude it

#### Scenario: Duplicate campaign submission
- **WHEN** staff retry a confirmed campaign or two customer records share an address
- **THEN** the same promotion is scheduled at most once per eligible address and staff can inspect sent, suppressed, failed and uncertain outcomes

#### Scenario: Transactional preference isolation
- **WHEN** a customer opts out of marketing
- **THEN** order-related notices remain independent of that choice and contain no promotional material
