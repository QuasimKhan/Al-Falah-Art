# Spec Delta

## Purpose

Allows the shop owner to keep public promotions and homepage messaging current, and to control coupon discounts without editing application code.

## ADDED Requirements

### Requirement: Administrators can manage storefront highlights
The system SHALL let an authorized administrator edit homepage highlights and offer banners, and turn each banner on or off.

#### Scenario: Administrator publishes a banner
- **WHEN** an administrator saves a banner and enables it
- **THEN** the banner appears in the public storefront

#### Scenario: Administrator disables a banner
- **WHEN** an administrator turns off an active banner
- **THEN** the banner is no longer shown publicly

### Requirement: Customers can view active promotions
The system SHALL show active promotion content on the storefront and SHALL omit disabled or expired promotions.

#### Scenario: Customer opens the storefront during a promotion
- **WHEN** a promotion is enabled and within its scheduled validity period
- **THEN** the storefront displays its current message and offer terms

### Requirement: Public pages show shop identity and release version
The public layout SHALL show the shop contact and address, copyright, the credit "Developed by Quasim", and a `v1.0.0` version badge in its footer.

#### Scenario: Visitor views a public page
- **WHEN** a visitor opens any public page
- **THEN** the footer displays the configured shop identity and the required developer credit and version badge

### Requirement: Administrators can manage coupon rules
The system SHALL let an authorized administrator create, edit, deactivate, and expire percentage or fixed-amount coupons, including minimum order value and validity dates.

#### Scenario: Administrator saves a coupon
- **WHEN** an administrator saves a coupon with valid discount, minimum order, and date values
- **THEN** the coupon becomes available for customer validation during its active period

### Requirement: Coupon validation follows configured limits
The system SHALL apply a coupon only when it is active, within its validity period, and the order meets its minimum value.

#### Scenario: Customer applies a valid coupon
- **WHEN** a customer applies an active coupon to an eligible order
- **THEN** the system returns the configured discount and records it in the order price snapshot

#### Scenario: Customer applies an ineligible coupon
- **WHEN** a coupon is inactive, expired, not yet valid, or its minimum order value is unmet
- **THEN** the system rejects the coupon and does not reduce the order total
