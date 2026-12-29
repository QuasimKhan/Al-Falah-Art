# Interface foundations

## Purpose

Give shoppers, returning customers and studio staff the same legible controls, predictable navigation and recoverable interactions.

## ADDED Requirements

### Requirement: UI01 Consistent contrast and hierarchy

All surfaces SHALL share role-based type, spacing, color, shape and elevation. Text including labels, placeholders and disabled copy SHALL reach 4.5:1. Essential control boundaries, state indicators and focus rings SHALL reach 3:1 against adjacent surfaces.

#### Scenario: Compare interaction states
- **WHEN** a reviewer checks normal, hover, pressed, selected, pending, disabled, invalid and focused states on paper, white, cream, wine and imagery
- **THEN** measured composite pairs meet both thresholds, status has a word or symbol alongside color, and equivalent actions are recognizable across storefront, account, login and Admin.

### Requirement: UI02 Script-safe reading and input

English, Hindi and Urdu SHALL retain usable line boxes, accurate language and direction, intact mixed-script values and legible controls during loading, resize and text enlargement.

#### Scenario: Long mixed copy
- **WHEN** long Hindi matras, Urdu ascenders and descenders, English identifiers and phone numbers appear together at 320–390, 768 and 1440 CSS px, before and after fonts resolve or fail
- **THEN** no meaningful glyph, amount, label or focus cue is clipped or overlaps its neighbor, reading and navigation order match the language, and a shortened title has a full accessible destination.

#### Scenario: Entry with zoom
- **WHEN** the user focuses an input, select or textarea on a phone or tablet, opens the keyboard or enlarges text to 200%
- **THEN** computed text is at least 16 CSS px, pinch zoom remains available, the focused field and its error can be scrolled clear of fixed bars, and fields grow or wrap without losing content.

### Requirement: UI03 Operable controls and layers

The interface SHALL keep focus visible, controls independently operable and floating actions clear of content. Consequential actions SHALL have explicit names and predictable disabled and busy states.

#### Scenario: Traverse without a pointer
- **WHEN** a user skips to content, traverses forward and backward with Tab and Shift+Tab and activates links with Enter and buttons with Enter or Space
- **THEN** the logical sequence reaches every available action once per intended stop, icon-only controls have accessible names, unavailable actions do nothing, and focus is visible outside sticky bars.

#### Scenario: Touch and stacked surfaces
- **WHEN** safe insets, a keyboard, a sticky action bar, navigation, chat, popover, drawer, confirmation and transient status coexist
- **THEN** the active layer receives input, the page can still reach its last action, no controls intersect, primary mobile controls are at least 44 × 44 CSS px and discrete targets are at least 24 × 24 with independent hit areas.

### Requirement: UI04 Modal ownership and teardown

Only the topmost modal SHALL hold keyboard focus and handle dismissal. Closing the last layer SHALL release every inherited scroll and interaction restriction.

#### Scenario: Dismiss one layer
- **WHEN** a confirmation opens over an editor and a user cycles both Tab directions, presses Escape or clicks the backdrop
- **THEN** focus stays in the confirmation, backdrop cannot discard work, Escape cancels only that decision, and focus returns to the editor trigger. A clean non-destructive sheet closes by Escape or backdrop and restores its opener.

#### Scenario: Interrupt the stack
- **WHEN** rapid open/close, navigation, Back, unmount, error fallback or parent-first removal occurs with two layers open
- **THEN** any remaining modal alone owns focus and lock. After the final removal the prior scrolling, position where applicable, padding and interactivity return, no invisible backdrop intercepts clicks, and focus moves to a surviving trigger or destination heading. Reopening still works.

### Requirement: UI05 Recoverable asynchronous actions

An action SHALL have a single pending owner, protect against repeated activation and expose recovery for failure, cancellation and unknown outcomes without overriding domain safeguards.

#### Scenario: Rapid repeat and failure
- **WHEN** a user double-clicks, taps twice or combines Enter and click before a slow request returns a definite failure, HTTP 500, timeout or abort
- **THEN** at most one intent is submitted, unrelated controls work, the pending indicator clears, the draft survives a recoverable failure, and a safe retry or outcome check is available. Late replies cannot replace newer state.

#### Scenario: Unknown result or render failure
- **WHEN** submission may already have succeeded, a route fails while busy, or the user leaves and comes back
- **THEN** the surface offers the existing outcome lookup or recovery path without silently repeating the operation. The error view allows retry or safe navigation and no stale lock or indefinite spinner remains.

#### Scenario: Interrupted connection
- **WHEN** Slow 3G delays the first load, a refresh fails offline or the connection returns
- **THEN** reserved space and a named pending state give way to results without a loading-induced jump, stale content is identified, retry is reachable and restored connectivity cannot silently repeat a write.

#### Scenario: Damaged storage and expired access
- **WHEN** storage is empty, malformed, inaccessible or contains an obsolete value, or an authorized page receives an expired session
- **THEN** the page falls back safely, shows the existing recovery or sign-in path once without a redirect loop, separates offline from expired, and never exposes a previous account’s data or assumes an unresolved operation failed.

### Requirement: UI06 Feedback and validation

Forms SHALL provide persistent contextual errors and accessible pending, success and failure feedback without depending on a timed notification.

#### Scenario: Correct an invalid form
- **WHEN** a submit reveals multiple invalid entries
- **THEN** the first issue receives focus, each invalid field names its own persistent explanation and remedy, entered data survives, valid corrections clear only their errors, and a success message is announced once without stealing focus.

### Requirement: UI07 Motion and verification

Transitions SHALL preserve geometry and user control. The reviewed matrix SHALL have zero critical or serious Axe violations and no unresolved keyboard or reflow blockers.

#### Scenario: Reduced motion and rapid reversal
- **WHEN** reduced motion is selected before navigation or changed during an interaction, including a slider, sheet or menu reversal
- **THEN** decorative movement stops, scrolling reaches the requested position immediately, final state remains evident, and no animation event is required for cleanup or access.

#### Scenario: Release matrix
- **WHEN** automated and manual checks run on shop, account, sign-in and staff views including open dialogs, errors and empty results
- **THEN** keyboard routes, focus, reflow, reading order and accessible names pass alongside zero critical or serious automated violations. Missing manual coverage is identified explicitly.
