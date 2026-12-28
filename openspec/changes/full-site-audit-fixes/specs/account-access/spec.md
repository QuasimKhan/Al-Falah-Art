# Account access

## Purpose

Preserve role boundaries, safe returns, session privacy and request limits.

## ADDED Requirements

### Requirement: A01 Remove credentials and private values from logs

Diagnostics and public errors SHALL exclude authentication material, private URLs, request contents and customer identifiers while preserving a safe correlation ID.

#### Scenario: Sensitive request and rejected provider response
- **WHEN** a sign-in callback, private receipt, tracking URL and failed provider call pass through application and proxy logging
- **THEN** Synthetic canaries in path, query, provider failure and invalid fields never appear in captured logs or public errors, including 404s. Operators can still correlate requests.

**Audit reference** — P0 Critical · SECURITY · `server/src/server.ts:47-72`, `server/src/routes/authRoutes.ts:68-80`, `server/src/routes/enquiryRoutes.ts:18-20`, `server/src/routes/records.ts:34-48`, `server/src/services/mail.ts:23-26`, `server/src/middlewares/errorHandler.ts:14-18,37-46`

### Requirement: A02 Protect logout and clear the full session

Logout SHALL require proof of intent for an active authenticated session and clear scoped identity even if server cleanup is incomplete.

#### Scenario: Logout under degraded storage
- **WHEN** a user submits logout with missing or valid CSRF proof and the transient session store is unavailable
- **THEN** Missing or stale proof cannot end a live session. Valid logout, repeat logout and an expired JWT leave no cached account data. A store outage is visible and retryable.

**Audit reference** — P1 High · SECURITY · `server/src/routes/authRoutes.ts:68-71`, `server/src/controllers/authController.ts:7-19`, `server/src/auth/cookies.ts:9-39`, `server/src/middlewares/authMiddleware.ts:60-79`, `client/src/store/useAuthStore.ts:42-47`

### Requirement: A03 Keep parallel Google sign-ins independent

Each Google sign-in attempt SHALL have a single-use, independently expiring state and a return destination bound to that attempt.

#### Scenario: Two tabs begin sign-in
- **WHEN** two sign-in attempts share a browser and callbacks arrive in either order
- **THEN** Two valid callbacks in reverse order can finish independently, including first visits. A replay, wrong host or ten-minute expiry cannot sign in or invalidate another valid pending start.

**Audit reference** — P1 High · BUG · `server/src/auth/authService.ts:32-60`, `server/src/routes/authRoutes.ts:20-49`, `server/src/server.ts:91-115`, `server/src/auth/authService.ts:5`

### Requirement: A04 Return staff to the requested screen

Login SHALL restore authorized internal destinations and approved filters on success or recoverable failure, preserving role checks.

#### Scenario: Staff open a job link
- **WHEN** a signed-out administrator follows a filtered order or enquiry link and completes sign-in
- **THEN** Filtered orders, a named enquiry, account detail and checkout resume correctly. Customer access denial, malformed IDs, external destinations and protocol-relative paths fall back safely.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `client/src/components/layout/AdminLayout.tsx:27-46`, `client/src/pages/admin/Login.tsx:47-80,162-180`, `client/src/lib/auth.ts:1-6`, `server/src/auth/authService.ts:32-45`, `server/src/controllers/authController.ts:26-37`

### Requirement: A05 Separate expiry from connection failures

The client SHALL distinguish guest, expired identity, forbidden action, stale CSRF and temporary network failure without automatically repeating writes.

#### Scenario: Concurrent sessions and network loss
- **WHEN** a protected tab loses connectivity or another tab renews the session
- **THEN** Guest startup is quiet, offline startup is retryable, expiry removes private panels, and two-tab token rotation recovers without silently replaying an order or treating a role denial as expiry.

**Audit reference** — P1 High · BUG · `client/src/store/useAuthStore.ts:28-47`, `client/src/lib/axios.ts:13-53`, `client/src/lib/queryClient.ts:13-24`, `client/src/components/layout/MainLayout.tsx:22-24`, `client/src/components/layout/AdminLayout.tsx:31-46`, `client/src/pages/Enquiry.tsx:292-303,390-401`

### Requirement: A06 Bound public and expensive API work

Public and resource-intensive operations SHALL enforce bounded work per actor and operation with a retry time for temporary rejection and separate capacity for critical callbacks.

#### Scenario: Capacity across instances
- **WHEN** two application instances receive requests at and above the configured request and upload limits
- **THEN** At the configured limit normal requests succeed. Above it expensive processing is skipped consistently across two instances. Legitimate five-file orders, idle streams, health and payment recovery remain functional.

**Audit reference** — P1 High · SECURITY · `server/src/server.ts:77-88,117-145`, `server/src/routes/records.ts:14-16,34-41`, `server/src/routes/authRoutes.ts:68-80`, `server/src/routes/enquiryRoutes.ts:17-20`, `server/src/routes/orderRoutes.ts:17-21`, `server/src/routes/paymentRoutes.ts:8-10`, `server/src/config/cloudinary.ts:19-32`
