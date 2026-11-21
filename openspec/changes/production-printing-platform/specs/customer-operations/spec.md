# Spec Delta

## Purpose

Gives the shop owner a dependable view of customer relationships and business activity so enquiries, repeat orders, and outstanding balances can be handled from one dashboard.

## ADDED Requirements

### Requirement: Administrators can search the customer directory
The system SHALL provide an administrator-only customer directory with contact details, saved addresses, and order summary information.

#### Scenario: Administrator searches for a customer
- **WHEN** an administrator searches by customer name, phone, or email
- **THEN** the system displays matching customer records and their summary details

### Requirement: Customer records show order history and balances
The system SHALL show each customer's orders, total settled spend, and current outstanding balances to authorized administrators.

#### Scenario: Administrator opens a customer record
- **WHEN** an administrator views a customer profile
- **THEN** the system displays that customer's order history, verified payments, outstanding dues, contact information, and saved addresses

### Requirement: Administrators can view operating metrics
The system SHALL summarize order counts and settled payment revenue for selectable reporting periods.

#### Scenario: Administrator views a monthly summary
- **WHEN** an administrator selects a month
- **THEN** the system reports orders created in that month and revenue from payments verified in that month
