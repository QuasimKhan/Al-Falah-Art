# Order records

## Purpose

Provide branded, verifiable receipts and reproducible accounting records for both modern orders and legacy enquiries.

## ADDED Requirements

### Requirement: Configurable shop identity
Global settings SHALL expose shop name defaulting to “Al Falah Art”, editable owner name with a placeholder, uploadable logo, phone, email, address, optional GST number and tagline. Documents and messages MUST omit unspecified optional fields.

#### Scenario: First use
- **WHEN** no owner or logo is configured
- **THEN** a branded text header uses the configured shop name without inventing an owner, GST registration or broken image

### Requirement: Customer receipt access
Customers SHALL view, print and download a legible PDF receipt through tracking with a valid matching tracking token. Authenticated administrators MAY also access it. Other requests MUST be denied, including access by order ID alone.

#### Scenario: Private record
- **WHEN** a visitor requests another order's receipt with an unrelated, malformed or revoked token
- **THEN** no receipt, contact details or confirmation of the target order is disclosed

#### Scenario: Itemized receipt
- **WHEN** an authorized user opens the receipt
- **THEN** print and PDF show shop identity and logo, order reference and date, customer details, product, dimensions, quality, backing, quantity, unit price, subtotal, discount, delivery, platform fee, total, paid, remaining, payment status, transaction references, modes, dates and ETA where applicable

### Requirement: Historical record integrity
Order records SHALL retain saved item, pricing, fulfillment, customer and shop details, every payment attempt and reversal, timestamped transitions, approval history by proof version and subsequent corrections. Historical reads MUST remain possible after catalog edits or deletion.

#### Scenario: Product removed after payment
- **WHEN** an administrator removes a product or changes its tiers and shop identity
- **THEN** an existing order retains its original commercial terms and identity, current payment history and dated adjustments, with unavailable legacy fields clearly indicated

### Requirement: Administrative exports
Administrators SHALL export a single order or filter by date range, production state and payment status across the full history. Branded PDF and Excel-friendly UTF-8 CSV MUST agree on records and totals and retain distinct transaction and approval histories.

#### Scenario: Range includes several payments per order
- **WHEN** staff export a range containing split payments, refunds and multiple proof decisions
- **THEN** each sale contributes once, transaction and refund totals reconcile, and the export identifies the applied date basis, time zone and filters

#### Scenario: Spreadsheet and access safety
- **WHEN** an authorized export includes user-entered formulas, quotes, newlines or multilingual text
- **THEN** text stays inert in spreadsheets, sensitive tokens and private file keys are excluded, and non-admin export attempts fail
