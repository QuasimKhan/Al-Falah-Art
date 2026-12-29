# Storefront experience

## Purpose

Keep print selection, price comparison, approval and follow-up readable and predictable across languages and devices.

These requirements extend H01–H21 and C05–C07 in [full-site-audit-fixes](../../../full-site-audit-fixes/proposal.md). Preserve that change’s route, content and gallery decisions.

## ADDED Requirements

### Requirement: SF01 Discoverable navigation and search

Customers SHALL reach search, language, contact, navigation and account actions without interference from docked or floating controls.

#### Scenario: Small viewport and long translations
- **WHEN** a visitor switches en → hi → ur, opens the menu or alerts and focuses search at 320 or 390 px with a short visual viewport and safe insets
- **THEN** only one panel is open, its last action is reachable, the correct reading direction persists, Escape restores the trigger and chat falls back in flow or clears the entire interaction area.

#### Scenario: No matches or outage
- **WHEN** category search returns zero results, a page fails to load or the customer returns from a product
- **THEN** Clear search retains the chosen category, Retry retains the failed query, stale data is distinguished from empty data, duplicate error panels are absent and Back restores the intended filter, sort and position.

#### Scenario: Contact options
- **WHEN** only a phone, only email, both or neither are configured
- **THEN** each available contact is recognizable at rest and opens the corresponding tel or mailto destination. Missing data creates no empty control. Phone and email remain readable in RTL.

### Requirement: SF02 Comparable print cards

Customers SHALL be able to compare products, availability, units and complete prices across compact and wide grids.

#### Scenario: Card count and extreme copy
- **WHEN** a collection has 1, 3 or 4 products with short, unbroken SEO-length, Hindi or Urdu titles
- **THEN** wide rows balance actual counts, one item keeps a bounded width, row heights match, titles reserve two script-safe lines with full names on detail, and the price or availability baseline aligns within 2 CSS px in the row.

#### Scenario: Zero, large and unavailable
- **WHEN** the supplied rate is ₹0, ₹1,23,456.78, a per-area rate, a quantity tier or unavailable at 320, 390, 768 and 1440 px
- **THEN** each genuine INR amount stays together in the correct direction with tabular digits, terms remain adjacent and legible, unavailable never appears as zero and no UI formatting changes the quote.

### Requirement: SF03 Resilient image selection

Gallery controls SHALL retain direction, position and accessible operation as images, language, device and motion settings change.

#### Scenario: Missing and single media
- **WHEN** no image URL exists, a URL fails, or exactly one distinct image remains
- **THEN** the reserved frame stays stable, missing media is clearly distinguishable from actual artwork, and a single or empty frame has no redundant arrows, dots or keyboard rail.

#### Scenario: Many images and input methods
- **WHEN** 10 or more images including a broken URL are navigated using swipe, Tab, Shift+Tab, Enter, Space, ArrowLeft, ArrowRight, Home and End, then the viewport or locale changes
- **THEN** the named rail and separate product link work independently. Forward is Right in LTR and Left in RTL. Home and End reach first and last. The position, displayed frame and sole current 8 px marker agree, each 24 × 24 px target is independent and visible on light or dark artwork when scrolled into view, and no focus or page-position jump occurs.

### Requirement: SF04 Understandable order review and account actions

The product, selection, design, contact, review, proof and tracking surfaces SHALL preserve the existing order state while presenting one clear next action.

#### Scenario: Quote to review
- **WHEN** a guest or signed-in customer changes size, material, quantity or delivery and advances through the order steps
- **THEN** visible choices, total, advance, due and units follow the current returned quote, the translated product name persists, stale values cannot authorize progression, and edit links return to the relevant step without losing valid input. The fixed action area clears all fields and terms.

#### Scenario: Sign-in, approval and tracking
- **WHEN** sign-in is required or the customer opens history, profile, an order, proof revision, reorder or tracking link
- **THEN** the appropriate return or recovery action remains visible. Version, confirmation, revision notes, progress, delivery and relevant totals remain legible. An outdated proof cannot appear approved, repeat input has one effect, and no private detail enters public metadata.
