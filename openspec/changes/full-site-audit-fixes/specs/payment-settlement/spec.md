# Payment settlement

## Purpose

Settle online and counter receipts, reversals and outstanding balances consistently.

## ADDED Requirements

### Requirement: M01 Round once in integer paise

Price calculations SHALL use checked integer paise with consistent half-up monetary rounding and a single ceiling for the shipment before applying courier bounds.

#### Scenario: Fractional rupee and gram boundaries
- **WHEN** a 70 g shipment costs 100 paise per kilogram and a separate ₹0.29 purchase has a 50% discount
- **THEN** The two examples yield 7 and 15 paise. Legacy read and quote agree or reject ambiguous precision. Pickup, flat bounds, max zero, large quantities and overflow have explicit tests.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `server/src/services/orderPricing.ts:83-102`, `server/src/controllers/enquiryController.ts:96-148`, `server/src/services/catalogAdminContract.ts:450-468`, `server/src/services/catalogReadContract.ts:66-75`, `server/src/services/orderPricing.ts:59-68`

### Requirement: M02 Keep unsettled debits visible across stock expiry

An unconfirmed payment SHALL remain recoverable after cancellation or reservation expiry. An uncertain debit SHALL block further collection against that obligation.

#### Scenario: Expiry races a capture
- **WHEN** the hold expires while a debit is awaiting confirmation
- **THEN** With the webhook withheld, a delayed capture is found, linked and surfaced once for manual review after expiry. No restored sale, second debit or double stock or coupon release occurs. A timely confirmed advance wins the opposite race.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `server/src/services/stockReservations.ts:134-156`, `server/src/services/orderLocks.ts:20-31`, `server/src/controllers/orderPaymentController.ts:329-348,543-603`, `server/src/controllers/orderController.ts:690-706`

### Requirement: M03 Retire reviewed attempts after verified refunds

The service SHALL resolve an unallocated capture independently of settled receipts and display a safe retry or review state on both tracking surfaces.

#### Scenario: Reviewed capture is refunded
- **WHEN** staff verify a full refund of a mismatched payment previously sent to review
- **THEN** A reviewed-only refund stops polling that attempt and permits a fresh checkout only if still due. A second capture refund leaves the first receipt intact. Partial or uncertain refunds remain blocked with a staff action.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `server/src/controllers/orderPaymentController.ts:299-328,478-484,558-580`, `server/src/controllers/recoveryController.ts:74-82`, `server/src/controllers/paymentController.ts:30-47`, `server/src/controllers/enquiryController.ts:45-53`, `client/src/pages/TrackOrder.tsx:209-232`

### Requirement: M04 Preserve counter payment identity across recovery

A counter transaction SHALL retain one economic identity across retries until staff deliberately begin a different payment.

#### Scenario: Lost receipt response
- **WHEN** staff record ₹200 against ₹1,000 due and reload after the response is lost
- **THEN** Timeout, refresh and retry resolve to one ₹200 receipt and ₹800 due. An explicitly new ₹200 receipt leaves ₹600. Changed amounts under the same key conflict.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `client/src/pages/admin/AdminOrders.tsx:305-325,349-365`, `server/src/controllers/orderPaymentController.ts:133-173,179-201`

### Requirement: M05 Unify financial scope across views

Financial views SHALL use the same confirmed receipts and reversals for each parent and exclude void debt. An enquiry receipt MUST NOT discharge a different order.

#### Scenario: One customer with two kinds of job
- **WHEN** a customer owes ₹1,000 on an order and pays ₹400 for a separate enquiry
- **THEN** The account list and detail agree at ₹1,000. The legacy receipt appears once in the designated all-sales report. Verified, historical, failed, refunded, overpaid and closed fixtures reconcile by parent.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `server/src/controllers/customerController.ts:87-116,131-149,165-170`, `server/src/controllers/paymentController.ts:49-56`, `server/src/services/finance.ts:112-129`, `server/src/controllers/orderPaymentController.ts:105-111`, `server/src/controllers/orderController.ts:661-674,895-900`, `server/src/controllers/recoveryController.ts:32-35`, `server/src/controllers/orderController.ts:864-875`

### Requirement: M06 Wait for checkout readiness

Checkout SHALL become available only after the payment interface is ready and the amount is still due.

#### Scenario: Checkout script unavailable
- **WHEN** a customer selects Pay on a legacy tracking page before the provider interface loads
- **THEN** A blocked script creates no attempt. A retry after successful load opens exactly one checkout. A timeout after authorization shows verification status until the server resolves it.

**Audit reference** — P1 High · BUG · `client/src/pages/TrackOrder.tsx:19-26,58-108,209-232`, `client/src/pages/CustomerOrderDetail.tsx:144-181`, `client/src/lib/payment.ts:9-21`

### Requirement: M07 Resolve historical pending attempts consistently

Equivalent historical and current payment states SHALL receive the same reconciliation and expiry handling.

#### Scenario: A legacy attempt has expired
- **WHEN** an enquiry has a provider order marked Pending past its deadline with no debit
- **THEN** A fixture in each supported capitalization closes once on confirmed expiry or settles once on capture. Missing provider evidence never authorizes a second debit.

**Audit reference** — P1 High · PAYMENT/MONEY · `server/src/controllers/paymentController.ts:38-48`, `server/src/controllers/orderPaymentController.ts:477-486,571-602`, `server/src/models/Payment.ts:53-65`

### Requirement: M08 Reconcile reversals of credited receipts

Both kinds of paid job SHALL show independently confirmed partial and full reversals, bound cumulative refunds by the credited amount and hold unexpected changes for review.

#### Scenario: Refund after successful settlement
- **WHEN** the provider reports a ₹200 refund on a previously credited ₹1,000 payment
- **THEN** One confirmed ₹200 reversal leaves ₹800 net with original receipt and reversal history. Duplicate, delayed, failed, excessive and out-of-order events never double reverse or auto-reopen production. A verified full cancellation leaves zero collectible.

#### Scenario: Staff resolve an unexpected reversal
- **WHEN** an administrator reviews a confirmed ₹200 reversal on a ₹1,000 paid job
- **THEN** Net cash stays ₹800. Collection stays blocked until a reasoned decision is saved with actor and time. A waiver leaves no debt. An explicit authorization on an eligible active job allows up to ₹200 at the normal collection step. Repeating the decision has no second effect. Completed jobs stay closed and no action initiates a debit.

**Audit reference** — P0 Critical · PAYMENT/MONEY · `server/src/controllers/orderPaymentController.ts:209-243,583-603`, `server/src/controllers/recoveryController.ts:49-58,74-108`, `server/src/services/finance.ts:80-99`, `server/src/models/Payment.ts:53-65`, `server/src/services/orderTransitions.ts:8-13`

### Requirement: M09 Use an explicit policy for new legacy quotes

New legacy and modern quotes for the same supported purchase SHALL use an explicit common fee and promotion policy and leave historical transactions intact.

#### Scenario: A legacy fee survives a policy change
- **WHEN** an old ₹10 fee exists while current checkout has no fee and the buyer quotes a ₹100 pickup with an advertised code
- **THEN** With identical supported inputs both estimates and submissions agree on fee, code, discount, delivery and advance. No quote creates settings or consumes a redemption. An old receipt still renders its saved policy.

**Audit reference** — P1 High · PAYMENT/MONEY · `server/src/controllers/enquiryController.ts:78-81,101-148,164-175,189-205`, `server/src/models/Settings.ts:10-19`, `server/src/models/SiteSettings.ts:121-133`, `server/src/controllers/catalogController.ts:334-365`, `server/src/services/orderPricing.ts:66-102`
