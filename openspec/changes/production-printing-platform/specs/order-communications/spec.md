# Spec Delta

## Purpose

Keeps customers and the shop owner informed about order progress using in-app updates, configured transactional email, and direct WhatsApp conversations that require no paid WhatsApp API.

## ADDED Requirements

### Requirement: Users can view order milestone notifications
The system SHALL create in-app notifications for important order milestones and make them available in the authenticated user's notification center.

#### Scenario: Order reaches a notification milestone
- **WHEN** an order advances to a configured milestone such as advance received, proof shared, revision updated, or ready for pickup or shipment
- **THEN** the affected customer and authorized administrators can view a notification describing the milestone

#### Scenario: User opens a notification
- **WHEN** a user selects an order notification
- **THEN** the system opens the related order and records the notification as read

### Requirement: Users receive configured transactional email
The system SHALL send email alerts for configured order milestones using the shop's configured SMTP delivery service.

#### Scenario: Email address is available for a milestone
- **WHEN** an order reaches a milestone configured for email and the recipient has an email address
- **THEN** the system sends a transactional email with the order reference and next action

### Requirement: Users can start an order-specific WhatsApp conversation
The system SHALL provide role-appropriate WhatsApp links with an encoded message containing the order reference and current status, without sending a message automatically.

#### Scenario: Customer opens the designer contact link
- **WHEN** a customer selects the WhatsApp contact action on an order
- **THEN** WhatsApp opens a conversation with the configured shop number and a prefilled order message for the customer to review and send

#### Scenario: Administrator opens the customer contact link
- **WHEN** an administrator selects the WhatsApp action for a customer order
- **THEN** WhatsApp opens the customer's available phone number with a prefilled order update for the administrator to review and send
