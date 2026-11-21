# Spec Delta

## Purpose

Collects accurate, culturally appropriate print requirements through mobile-friendly forms that support Urdu, Hindi, English, mixed-language content, and customer-provided references.

## ADDED Requirements

### Requirement: Order forms follow the configured product category
The system SHALL render the required fields for a product from its administrator-configured category form definition and SHALL support adding print categories without a code release.

#### Scenario: Customer selects a configured product
- **WHEN** a customer selects a product with an active form definition
- **THEN** the system displays that definition's fields and validation rules

#### Scenario: Form definition changes
- **WHEN** an administrator publishes a revised form definition
- **THEN** new order forms use the revision while submitted order content remains unchanged

### Requirement: Customers can enter Urdu, Hindi, English, and mixed-language content
The system SHALL support Unicode entry and display for Urdu, Hindi, and English, with explicit text-direction controls and readable script-appropriate fonts.

#### Scenario: Customer enters right-to-left Urdu content
- **WHEN** a customer selects right-to-left direction for an Urdu content field
- **THEN** the input and its saved preview render from right to left without changing the entered text

#### Scenario: Customer enters mixed scripts
- **WHEN** a customer enters Urdu, Hindi, and English in the same order
- **THEN** the system preserves the text and displays each script legibly in customer and admin order views

### Requirement: Wedding card forms collect culturally tailored event details
The wedding card form SHALL collect event type, required groom and father names, conditional bride name details, and event logistics needed to prepare the card.

#### Scenario: Customer includes the bride's name
- **WHEN** the customer enables "Include Bride's Name?"
- **THEN** the form requires the bride's name and father's name

#### Scenario: Customer omits the bride's name
- **WHEN** the customer disables "Include Bride's Name?"
- **THEN** the form requires the bride's father's name, omits bride-name content, and specifies father-only D/o wording for the proof

#### Scenario: Customer enters wedding logistics
- **WHEN** the customer completes a wedding card order
- **THEN** the form supports Nikah, Walima, or Both; date, time, venue/address; Barat, Nikah, Rukhsati, and Walima program entries; Muntazir or Azeezan RSVP wording; and relatives' names

### Requirement: Poster and pamphlet forms use familiar size descriptions
The system SHALL let customers provide multilingual poster or pamphlet content and choose from plain-language size options defined for the selected product.

#### Scenario: Customer configures a poster
- **WHEN** a customer selects a poster or pamphlet product
- **THEN** the form offers configured labels such as Small Handbill (Notebook Size / A5), Standard Wall Poster (A3), Large Shop Poster (A2), or Door/Event Banner, and accepts multilingual text and optional logo or image references

### Requirement: Customers can attach custom design references
The system SHALL allow an authenticated customer to attach supported reference designs or sketches to an order and SHALL associate each uploaded file with that order.

#### Scenario: Customer uploads a reference
- **WHEN** an authenticated customer submits a supported reference file with an order
- **THEN** the file is available to the assigned order and its authorized administrators

### Requirement: Order prices are calculated and recorded by the system
The system SHALL calculate product price from configured quantity slabs and applicable delivery and coupon rules, and SHALL store the resulting price breakdown with the submitted order.

#### Scenario: Customer requests a price estimate
- **WHEN** a customer provides a product, valid quantity, delivery mode, and optional coupon
- **THEN** the system returns the applicable unit price, subtotal, discount, delivery charge, total, and advance amount

#### Scenario: Customer submits an order after estimating
- **WHEN** a customer submits order details
- **THEN** the system recalculates price from current server-side rules and stores that price snapshot instead of trusting a client-supplied amount
