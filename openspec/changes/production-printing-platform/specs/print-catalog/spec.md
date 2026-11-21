# Spec Delta

## Purpose

Lets customers discover available print products and design references, while letting the shop owner keep the catalog, availability, pricing, and category-specific order fields current without code changes.

## ADDED Requirements

### Requirement: Visitors can browse active categories and products
The system SHALL display active print categories and products to visitors without requiring sign-in.

#### Scenario: Visitor opens a category
- **WHEN** a visitor selects an active category
- **THEN** the system displays the active products assigned to that category

#### Scenario: Product is hidden
- **WHEN** an administrator marks a product unavailable or hidden
- **THEN** the system removes it from public catalog results while retaining its historical order references

### Requirement: Product details explain sizes and quantity pricing
The system SHALL present product sizes in plain language and show configured quantity-based price information before customers begin an order.

#### Scenario: Customer compares print sizes
- **WHEN** a customer views poster or pamphlet options
- **THEN** the system uses familiar size descriptions with a standard size reference where configured

#### Scenario: Customer views a product with pricing slabs
- **WHEN** a customer views a product with configured quantity slabs
- **THEN** the system displays the applicable quantity ranges and their unit prices

### Requirement: Visitors can browse and select design samples
The system SHALL display active design samples with their associated product or category and provide a way to carry a selected sample into a new order.

#### Scenario: Customer selects a design sample
- **WHEN** a customer chooses a sample and starts an order for its product
- **THEN** the order form identifies the chosen sample as the customer's reference

### Requirement: Administrators can manage catalog content
The system SHALL let an authorized administrator create, edit, activate, hide, and organize categories, products, design samples, descriptions, images, and pricing slabs from the dashboard.

#### Scenario: Administrator updates a product
- **WHEN** an administrator saves a valid product update
- **THEN** the public catalog reflects the saved details and availability

#### Scenario: Administrator configures a category form
- **WHEN** an administrator saves a valid category-specific form definition
- **THEN** the definition is available to the order form for products in that category

### Requirement: Public product pages provide crawlable metadata
The system SHALL expose stable, descriptive page titles, summaries, canonical URLs, and product information for public category and product pages.

#### Scenario: Search crawler requests a product page
- **WHEN** a crawler requests a public product URL
- **THEN** the response exposes the product's title and summary without requiring an authenticated session
