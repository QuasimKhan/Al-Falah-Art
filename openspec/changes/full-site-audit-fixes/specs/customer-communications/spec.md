# Customer communications

## Purpose

Deliver updates to the intended recipient with consent and recoverable outcomes.

## ADDED Requirements

### Requirement: N01 Bind contact actions to the displayed order

A private order contact action SHALL use the verified recipient for that job and disclose any conflicting contact information before messaging.

#### Scenario: A customer changes phone numbers
- **WHEN** a repeat customer supplies a new phone for job B and staff open job A
- **THEN** Two orders for one profile retain distinct intended recipients. Missing or ambiguous numbers disable sending until verified. The decoded message contains only the selected order and link.

**Audit reference** — P0 Critical · SECURITY · `server/src/controllers/orderController.ts:477-480,545-549,735-750`, `client/src/pages/admin/AdminOrders.tsx:165-199`, `client/src/components/admin/OrderActions.tsx:50-72,82-96`, `client/src/components/admin/PrintJobSheet.tsx:71`

### Requirement: N02 Generate links for the correct origin and format

Transactional messages SHALL provide equivalent working receipt, proof and tracking destinations in plain text and HTML across supported deployments.

#### Scenario: Reading a receipt away from the API origin
- **WHEN** a customer opens an email from a deployment with separate web and API hosts
- **THEN** In split and proxied configurations both formats open the expected receipt MIME type and authenticated proof. No internal origin leaks. Legacy and staff messages retain their own destinations.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `server/src/services/mail.ts:40-52,75-83`, `server/src/services/communications.ts:147-159`, `client/vercel.json:1-7`, `client/server.mjs:55-57,170-171`, `client/src/components/PaymentSummary.tsx:96-109`, `server/src/config/environment.ts:7-20`

### Requirement: N03 Make all unread alerts reachable

Recipients SHALL be able to find and mark every unread alert and open its authorized job. The count MUST represent all unread items.

#### Scenario: More alerts than the visible page
- **WHEN** a user receives nine unread alerts and later exceeds a hundred total alerts
- **THEN** Users can open and clear the oldest of 101 mixed alerts, including from two tabs. Staff land on the correct job. Other recipients cannot read or mark it.

**Audit reference** — P1 High · BUG · `server/src/controllers/notificationController.ts:4-10`, `client/src/components/layout/Navbar.tsx:49-64,92-128`, `server/src/services/communications.ts:85-109`

### Requirement: N04 Honor the audience staff confirmed

A campaign SHALL reach only members of the audience approved for that exact message who remain eligible at sending time.

#### Scenario: Audience changes between preview and send
- **WHEN** a new subscriber opts in as a previously included recipient withdraws consent
- **THEN** An added subscriber never joins a confirmed batch. Withdrawal, provider block, zero recipients, changed content and a retried send do not widen or duplicate delivery.

**Audit reference** — P1 High · BUG · `client/src/components/admin/Campaigns.tsx:15-55`, `server/src/routes/mail.ts:68-78,100-137,151-205`

### Requirement: N05 Resolve uncertain deliveries safely

An ambiguous delivery SHALL require an auditable resolution before another send. Staff MUST distinguish confirmed, failed and uncertain outcomes.

#### Scenario: The provider response is lost
- **WHEN** a sending process times out or restarts before delivery acknowledgement
- **THEN** A simulated provider timeout or restart leaves a visible actionable incident. Confirmed delivery is never resent. A verified non-send allows one retry. Locked or stale recovery reports conflict.

**Audit reference** — P1 High · BUG · `server/src/services/communications.ts:123-174`, `server/src/services/mail.ts:9-33`, `server/src/routes/mail.ts:80-99,138-149,201-212`, `server/src/controllers/recoveryController.ts:25-28,64-69`, `client/src/components/admin/Campaigns.tsx:99-125`

### Requirement: N06 Isolate milestone failures and bound retries

A failing update SHALL leave unrelated notifications and email deliverable and be recoverable without duplicate delivery.

#### Scenario: First event repeatedly fails
- **WHEN** the first milestone cannot be scheduled while later jobs remain ready
- **THEN** One poison event cannot starve the next 50 jobs or notifications. Replay after partial fan-out produces one row per recipient and a diagnosable failed event.

**Audit reference** — P1 High · BUG · `server/src/services/communications.ts:64-71,111-120,178-230`, `server/src/server.ts:153-176`, `server/src/models/EmailJob.ts:24-41`

### Requirement: N07 Unify phone destinations

Phone and WhatsApp actions SHALL agree on a validated international destination and preserve the original message and order link.

#### Scenario: Phone formats differ
- **WHEN** the studio saves an Indian mobile number with a local trunk zero
- **THEN** Indian local, trunk, country-prefixed and supported international examples reach the same intended contact across pages. Invalid inputs hide actions. Decoding once preserves line breaks, ampersands, Urdu and the intended URL.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `client/src/components/layout/StudioNavigation.tsx:28-49`, `client/src/lib/whatsapp.js:1-12`, `client/src/components/admin/OrderActions.tsx:54-72,82-96`, `client/src/pages/CustomerOrderDetail.tsx:278-284`, `client/src/components/layout/MainLayout.tsx:55-64`

### Requirement: N08 Localize order status messages

Order messages SHALL express status and surrounding text in the chosen language with legible mixed-direction references.

#### Scenario: A localized message contains an order ID
- **WHEN** staff or a customer prepare a message for an order awaiting an advance
- **THEN** Decoded English, Hindi and Urdu messages contain the appropriate translated state and intact order reference with and without a link.

**Audit reference** — P2 Medium · I18N/RTL · `client/src/components/admin/OrderActions.tsx:54-78`, `client/src/lib/studio.ts:47-63`, `client/src/lib/whatsapp.js:7-11`
