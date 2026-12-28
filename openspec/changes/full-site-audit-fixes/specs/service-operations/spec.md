# Service operations

## Purpose

Keep routing, readiness, worker recovery and deployment instructions consistent.

## ADDED Requirements

### Requirement: I01 Align production API routing and authentication origins

Supported deployments SHALL expose a validated credentialed API base, an exact sign-in callback and a clear recovery path for blocked sessions or incorrect response types.

#### Scenario: Separate client and API deployments
- **WHEN** a hosted storefront opens sign-in and performs a protected action with or without third-party cookies
- **THEN** Both supported deployment profiles return API JSON, sign in and perform a protected mutation. Blocked cookies show actionable recovery without a loop. Development stays HTTP and /api appears once.

**Audit reference** — P1 High · INFRA/DEV-PROD · `client/src/lib/axios.ts:3-11`, `client/src/lib/auth.ts:2-6`, `client/vercel.json:1-7`, `server/src/server.ts:33-38,77-114`, `server/src/auth/cookies.ts:9-20`, `server/src/config/environment.ts:8-20,45-61`, `nginx.conf:34-43`

### Requirement: I02 Drain workers and expose persistent failures

A stopping instance SHALL stop accepting new work, release or finish outstanding work safely and expose recoverable failures to operators.

#### Scenario: Rolling restart during a worker pass
- **WHEN** one of two active instances is terminated during a payment, stock, notification or email task
- **THEN** A two-instance restart during each job type loses no pending work. Expired claims recover once, ambiguous sends wait for review, and permanent failures surface without hiding new work.

**Audit reference** — P1 High · BUG · `server/src/server.ts:149-218`, `server/src/services/orderStream.ts:18-60`, `server/src/controllers/orderPaymentController.ts:583-603`, `server/src/services/stockReservations.ts:134-168`, `server/src/routes/mail.ts:138-149`

### Requirement: I03 Distinguish liveness from deployment readiness

The operational monitor SHALL distinguish a running process from a service ready to accept orders and target the active deployment.

#### Scenario: Database connectivity is lost
- **WHEN** the process remains alive but cannot reach its database
- **THEN** A simulated lost database leaves liveness green and readiness red. The deployment check blocks, the operator is notified and a stale host receives no scheduled traffic.

**Audit reference** — P3 Low · INFRA/DEV-PROD · `.github/workflows/keep-alive.yml:12-17`, `server/src/server.ts:131-142`, `.github/workflows/deploy.yml:39-45,121-126`

### Requirement: I04 Make worker diagnostics comparable

Worker results SHALL include consistent, redacted timing, workload and failure information usable across restarts.

#### Scenario: Repeated slow worker pass
- **WHEN** a worker is busy when its next interval starts and later encounters a provider error
- **THEN** A slow pass, empty pass, retry and failed pass are distinguishable in captured production logs without secrets or recipient data. Development shows one sanitized line per event.

**Audit reference** — P3 Low · INFRA/DEV-PROD · `server/src/server.ts:47-73,153-209`, `server/src/services/mail.ts:23-27`, `server/src/config/db.ts:4-11`

### Requirement: I05 Remove verified unused starter code

The maintained build inputs SHALL exclude abandoned starter styles and unused imports while preserving supported public appearance and authentication behavior.

#### Scenario: Maintenance check on both entries
- **WHEN** the browser and server-rendered entries and authentication router are checked after cleanup
- **THEN** Search shows no remaining imports of the deleted stylesheet. Type checks, lint, client build, SSR rendering and auth tests pass with unchanged appearance.

**Audit reference** — P3 Low · BUG · `client/src/App.css:1-27`, `client/src/main.tsx:1-9`, `server/src/routes/authRoutes.ts:1-11,68-81`

### Requirement: I06 Document upload limits at each layer

Deployment guidance SHALL distinguish each supported upload size and count from the aggregate request ceiling.

#### Scenario: Several valid private files
- **WHEN** an operator evaluates whether two 15 MiB files can be submitted together
- **THEN** The guide predicts one and five private-file requests, public-image limits and aggregate rejection correctly. Proxy and application errors both give actionable feedback.

**Audit reference** — P3 Low · INFRA/DEV-PROD · `docs/DEPLOYMENT_GUIDE.md:39`, `nginx.conf:30`, `server/src/config/cloudinary.ts:19-32`, `server/src/routes/orderRoutes.ts:17-28`

### Requirement: I07 Return consistent missing-page and indexing signals

An unknown public route SHALL return a genuine non-indexable missing page while valid routes retain their own canonical and indexing policy.

#### Scenario: Browser leaves a missing page
- **WHEN** a user loads an unknown path or absent product and navigates to an available collection
- **THEN** Direct misses return 404 and noindex. Navigating to a valid catalog restores indexability and exactly one canonical. Valid account and staff routes still load, and temporary upstream errors do not become permanent missing pages.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `client/server.mjs:55-57,79-102,166-172`, `client/src/App.tsx:159-175,220-227`, `client/src/lib/ssrDocument.js:49-53`, `client/src/lib/metadata.ts:3-17`, `client/vercel.json:1-7`
