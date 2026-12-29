# Studio operations

## Purpose

Let staff scan queues, act on a customer job and edit the catalog from a phone or desktop without losing their place or draft.

These presentation requirements build on W01–W12 and C01–C08 in [full-site-audit-fixes](../../../full-site-audit-fixes/proposal.md).

## ADDED Requirements

### Requirement: ST01 Scannable staff records

Staff SHALL see the job or customer identity, status, important amounts and next action without guessing what lies outside the viewport.

#### Scenario: Compare a long list
- **WHEN** staff search or change a queue, filter, existing sort or page in a large list at 390, 768 and 1440 px
- **THEN** identity, state and relevant due amount are visible at the starting edge, counts retain their scope, amounts align, and remaining columns have visible and keyboard-accessible paths. Reading order, column labels and filter state survive resize and return navigation.

#### Scenario: Empty, stale and failed data
- **WHEN** dashboard, order history, inventory or customer data is pending, empty, partially missing, stale or fails
- **THEN** headings and landmarks remain coherent, missing amounts never appear as zero or NaN, empty queues explain their scope, and an appropriate retry or reset is available without losing valid filters. Empty scrollers create no keyboard trap.

### Requirement: ST02 Explicit editing and conflict recovery

Staff SHALL be able to distinguish immediate changes from draft edits and choose whether to abandon unsaved work.

#### Scenario: Unintentional departure
- **WHEN** a staff member changes a category name, variant, customer question, setting or campaign draft and tries switching tabs, records, routes, Back or closing an editor
- **THEN** an intentional guard protects the draft. Keep editing returns focus and preserves all fields, Discard abandons only the intended draft, and successful save or an unchanged form causes no spurious prompt.

#### Scenario: Pending save, conflict or failure
- **WHEN** staff activate Save twice, a stale version comparison appears, a request fails, or two responses arrive out of order
- **THEN** one pending operation owns its save control, current values survive, comparison and reapply remain explicit, retry is safe and a successful save announces the affected record once. An automatic selector advertises its effect before activation.

#### Scenario: Destructive choice
- **WHEN** a proposed action removes a live choice, changes an order, discards work or confirms a campaign
- **THEN** staff can identify the affected object and consequence, cancel without a write or unintended dismissal, and retain the existing confirmation and permission requirements.

### Requirement: ST03 Accessible editors and image guidance

Each visible staff field SHALL have a persistent name, instructions and a recoverable error path. Image selection SHALL show intended placement before upload.

#### Scenario: Category questions and prices
- **WHEN** staff add, edit, remove or reorder questions, price tiers and options
- **THEN** every control including Field type exposes a distinct row-specific name, errors reference the correct field, new rows have predictable focus, and translated labels and valid entries survive correction.

#### Scenario: Studio artwork
- **WHEN** staff select, replace, remove or cancel a category cover, product image, template, portrait, hero or proof
- **THEN** applicable formats, limits and intended crop or document constraints are visible before selection. A rejected replacement cannot silently retain a pending upload. Progress, retry, cancellation where supported and the last saved state remain distinct. Private proof media stays private.

### Requirement: ST04 Actionable staff sheets

Staff SHALL reach every sheet action and return to the originating record after dismissal, including on narrow or short screens.

#### Scenario: Proof and job sheet
- **WHEN** staff open Share proof with Enter, cycle focus, dismiss with Escape, open the job sheet, print-preview and return
- **THEN** focus returns to the invoking action or surviving record heading, scrolling works, mixed-direction content remains readable, and print output excludes navigation and interactive chrome.

#### Scenario: Phone editing
- **WHEN** the keyboard or a bottom inset reduces available space while editing settings, print options, a proof, dispatch or customer contact information
- **THEN** navigation and action bars do not cover focused fields or one another. The final control and persistent errors are reachable, even when a footer must move into the scrolling flow.
