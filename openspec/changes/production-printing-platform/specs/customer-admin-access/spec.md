# Spec Delta

## Purpose

Provides low-friction Google identity for customers and tightly restricted access for the shop owner, while keeping public catalog browsing open and existing tracking links usable.

## ADDED Requirements

### Requirement: Public browsing does not require an account
The system SHALL allow visitors to browse active public catalog and offer content without signing in.

#### Scenario: Visitor browses the catalog
- **WHEN** a visitor opens a public catalog or offer page without an authenticated session
- **THEN** the system displays active public content

### Requirement: Customers authenticate before submitting an order
The system SHALL require a customer Google account before accepting order content, reference uploads, or a new order submission.

#### Scenario: Visitor begins order submission
- **WHEN** an unauthenticated visitor attempts to save or submit customization content
- **THEN** the system prompts them to continue with Google sign-in and preserves non-sensitive form progress where supported

#### Scenario: Customer signs in with Google
- **WHEN** Google confirms a customer's identity
- **THEN** the system creates or retrieves the customer's account and allows the customer to continue their order

### Requirement: Admin access is restricted to allowlisted Google accounts
The system SHALL authorize admin pages and APIs only for authenticated Google identities on the configured admin allowlist.

#### Scenario: Allowlisted administrator opens an admin page
- **WHEN** an allowlisted administrator signs in with Google
- **THEN** the system grants access to admin capabilities

#### Scenario: Non-allowlisted identity requests admin access
- **WHEN** a signed-in Google identity is not on the admin allowlist
- **THEN** the system denies admin pages and APIs without granting elevated access

### Requirement: Customer records and orders are private to their owner
The system SHALL restrict customer dashboards and account-bound order data to the authenticated customer who owns that data, except for explicitly public tracking links already issued for legacy enquiries.

#### Scenario: Customer requests another account's order
- **WHEN** a customer requests an order owned by a different account
- **THEN** the system denies the request and does not disclose the order details

#### Scenario: Customer opens a previously issued tracking link
- **WHEN** a valid tracking token belongs to an enquiry created before account-based ordering
- **THEN** the system continues to show its existing customer-facing tracking information

### Requirement: Customers can end their authenticated session
The system SHALL allow customers and administrators to sign out and SHALL reject subsequent protected requests made with the ended session.

#### Scenario: Signed-in user signs out
- **WHEN** a signed-in user completes sign-out
- **THEN** the system clears the active session and protected pages require authentication again
