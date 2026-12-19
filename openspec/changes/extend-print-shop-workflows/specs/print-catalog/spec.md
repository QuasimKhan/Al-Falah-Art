# Print catalog

## Purpose

Let staff sell varied print products with understandable choices and reproducible quantity pricing.

## ADDED Requirements

### Requirement: Product-specific setup
Staff SHALL be able to create categories with generated unique slugs and assign each product an appropriate order form, design method, optional size, quality, backing, finish, color, wording, upload settings and usual processing days. Product settings SHALL override inherited settings. Editors MUST use ordinary language and explain technical terms.

#### Scenario: Mixed print shop
- **WHEN** staff configure stamps, carry bags, batuwa pouches, ID cards, stickers, flex banners, certificates, bill books, visiting cards and invitations
- **THEN** each customer sees only relevant inputs, including stamp text without paper weight or wedding names and poster copy without invitation fields

#### Scenario: Missing configuration
- **WHEN** a product lacks a permitted design method or a required active studio template
- **THEN** staff see what to configure and customers see an explanation with an available alternative before starting an unusable checkout

### Requirement: Ordered galleries
Staff SHALL upload multiple product photos, review thumbnails, pick a cover, reorder and remove photos with confirmation. Customers SHALL see the same cover and order, with a fallback for unavailable images.

#### Scenario: Replace the cover
- **WHEN** a staff member removes the cover from a saved gallery
- **THEN** the next selected or first available photo becomes the cover and previous order snapshots remain intact

### Requirement: Sellable variants and quantity tiers
The catalog SHALL support named combinations of dimensions in inches or feet, material, backing, finish and color. Each combination or shared size price list SHALL allow non-overlapping inclusive quantity tiers edited as “From”, “To”, “₹ each” and “Add price tier”. GSM is optional secondary detail behind a plain quality name.

#### Scenario: Different stock and price
- **WHEN** a customer changes from Regular Standard (130 GSM) to Adhesive Thick (170 GSM)
- **THEN** the selected combination determines the price and availability, with no substitution from another variant

#### Scenario: Boundary quantities
- **WHEN** tiers are 1–99 at ₹20 and 100+ at ₹15
- **THEN** 99 costs ₹1,980 and 100 costs ₹1,500 before adjustments, overlapping tiers cannot be saved and uncovered quantities cannot be purchased

### Requirement: Recognizable dimensions
Each offered size SHALL show its name, width, height, unit, familiar reference and a proportional rectangle that updates on selection or custom entry. Custom sizes MUST respect configured minimum and maximum dimensions on both client and server.

#### Scenario: Compare a page with a shop sign
- **WHEN** a customer selects A4, 12 × 18 inches or 3 × 2 feet
- **THEN** the choices describe a notebook page, wall poster or small shop board respectively, and orientation and proportions match the dimensions

### Requirement: Custom print pricing
Staff SHALL select area or fitting-sheet pricing for products accepting custom sizes. The quote MUST disclose the chargeable area or sheet and matching quantity rate. Unsupported sizes MUST produce actionable errors.

#### Scenario: Area-priced flex
- **WHEN** two 36 × 24 inch banners use a ₹30 per square foot tier
- **THEN** the quote shows six square feet per piece, ₹180 each and ₹360 subtotal, the same as two 3 × 2 foot banners

#### Scenario: Sheet-priced poster
- **WHEN** an 11 × 17 inch print fits 12 × 18 and 18 × 24 inch sheets of the selected material
- **THEN** the smallest eligible sheet sets the rate and the requested dimensions remain visible on the job
