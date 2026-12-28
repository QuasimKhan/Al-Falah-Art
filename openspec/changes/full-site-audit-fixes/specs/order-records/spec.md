# Order records

## Purpose

Keep exports, carrier links, record access and business dates consistent.

## ADDED Requirements

### Requirement: R01 Use Indian business calendar boundaries

Reports SHALL use validated Indian business calendar boundaries and clearly identify whether the event is creation or settlement.

#### Scenario: Reporting at midnight
- **WHEN** a receipt is recorded at 00:15 India time on 1 July with the server running in UTC
- **THEN** 00:00 IST and the final millisecond of June land in adjacent correct buckets even on a UTC device. Invalid months return 400 and same-event totals agree.

**Audit reference** — P1 High · PAYMENT/MONEY · `server/src/controllers/customerController.ts:156-174`, `client/src/pages/admin/AdminCustomers.tsx:17-21`, `server/src/routes/records.ts:108-120`, `client/src/pages/admin/AdminSettings.tsx:77-81`

### Requirement: R02 Expose controlled tracking link renewal

A staff member SHALL be able to renew tracking and receipt access once per current revision with explicit confirmation and immediate revocation of prior access.

#### Scenario: Two staff members renew a link
- **WHEN** two tabs attempt renewal from the same displayed order or enquiry
- **THEN** Only one stale-tab renewal succeeds. Old links stop resolving, new copy, receipt and future mail agree, and no message is sent automatically.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `server/src/routes/records.ts:34-68`, `client/src/components/admin/OrderActions.tsx:50-124`, `client/src/pages/admin/EnquiryDetail.tsx:94-108`, `server/src/services/mail.ts:40-52`

### Requirement: R03 Validate carrier destinations before dispatch

Dispatch SHALL accept only valid secure carrier URLs and remain usable with a tracking number alone.

#### Scenario: A carrier link has no host
- **WHEN** a staff member submits a carrier and tracking number with a bare HTTPS scheme
- **THEN** A missing URL remains allowed. A hostless or invalid value cannot advance dispatch. A valid encoded carrier link survives the response and opens with safe external-link attributes.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `server/src/controllers/orderController.ts:901-919`, `client/src/pages/CustomerOrderDetail.tsx:516-527`

### Requirement: R04 Make export scope visible and reproducible

Exports SHALL identify their record types and query scope and support downloading the exact selected result set within the stated limit.

#### Scenario: Search narrows a queue
- **WHEN** staff search for one job, then export with other orders and enquiries present
- **THEN** The same filtered fixtures yield the same IDs across all pages, print, CSV and PDF. Combined history requires explicit selection. Exactly 500 rows work and 501 prompts a narrower range without silently dropping rows.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/pages/admin/AdminOrders.tsx:74-89,111-128`, `client/src/components/admin/OrderActions.tsx:6-36`, `server/src/controllers/orderController.ts:722-754`, `server/src/routes/records.ts:108-142`
