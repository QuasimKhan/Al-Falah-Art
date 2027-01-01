# Spec Delta

## Purpose

Let verified purchasers describe delivered goods and share moderated ratings with visitors.

## ADDED Requirements

### Requirement: Eligibility
Only an authenticated owner of a completed item SHALL publish one editable review per purchase. Votes and reports MUST be unique and text safe.

#### Scenario: a duplicate or foreign submission arrives
- **WHEN** a duplicate or foreign submission arrives
- **THEN** the server rejects it without changing product ratings

### Requirement: Moderation
Staff SHALL control approval, feature, reply, hide and reject. Public pagination, sorting, rating counts, histograms and structured data MUST reflect only published non-deleted reviews.

#### Scenario: a published review is hidden
- **WHEN** a published review is hidden
- **THEN** its contribution disappears atomically

### Requirement: Prompt
Delivered unreviewed items SHALL support a queued star and comment prompt and account-persistent snooze or dismissal.

#### Scenario: a buyer defers on one device
- **WHEN** a buyer defers on one device
- **THEN** a second device respects the same choice
