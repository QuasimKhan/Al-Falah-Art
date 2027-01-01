# Spec Delta

## Purpose

Allow staff to run limited, scheduled promotions with respectful scroll-based discovery.

## ADDED Requirements

### Requirement: Discount priority
Single, category, threshold, fixed or percentage combo, buy-get and quantity rules SHALL enforce UTC windows, priority, caps, coupon and offer stacking and atomic user and total limits.

#### Scenario: two checkouts compete for the last use
- **WHEN** two checkouts compete for the last use
- **THEN** at most one receives the discount

#### Scenario: a qualifying purchase still has an unpaid advance
- **WHEN** a promotion depends on several items and a required advance is unpaid
- **THEN** packing and printing of the linked jobs wait for those advances, independently of print proof status, and an expired qualifying hold releases unstarted free gifts

### Requirement: Campaign display
Staff SHALL preview localized artwork, theme, CTA, attached products, layout, route, device, audience and frequency rules. Only validated internal links MUST be used.

#### Scenario: an eligible page is scrolled past the configured threshold
- **WHEN** an eligible page is scrolled past the configured threshold
- **THEN** one accessible offer appears unless a more important dialog is active

### Requirement: Dismissal
Escape and a 44px close target SHALL restore focus, respect revision-based dismissal and exclude checkout, payment, staff and developer routes.

#### Scenario: the visitor dismisses a revision
- **WHEN** the visitor dismisses a revision
- **THEN** the same revision stays hidden for the selected period
