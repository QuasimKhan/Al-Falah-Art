# Print files

## Purpose

Protect selected artwork, previews and the lifecycle of uploaded assets.

## ADDED Requirements

### Requirement: F01 Drop rejected artwork replacements

A rejected selection SHALL clear prior artwork from the active submission and prevent progress until the customer chooses a valid replacement or another permitted source.

#### Scenario: A replacement is invalid
- **WHEN** a customer selects valid file A and then an oversized file B
- **THEN** An invalid replacement or six-file selection cannot submit A. Reselecting valid files updates preview, review and multipart bytes together.

**Audit reference** — P0 Critical · BUG · `client/src/pages/Enquiry.tsx:328-331,364-370,751-796,848-855`

### Requirement: F02 Recover abandoned uploads and cleanup failures

Every accepted asset SHALL acquire a valid business reference or remain eligible for safe accountable cleanup. Shared and historical files MUST survive cleanup.

#### Scenario: File transfer succeeds but the record fails
- **WHEN** a preview succeeds before the template save fails or the owner abandons the editor
- **THEN** Abandonment, duplicate template, failed product save and provider deletion failure leave either a live reference or a retryable cleanup record. Shared covers and retained historical files are never deleted.

**Audit reference** — P1 High · BUG · `server/src/services/privateAssets.ts:12-23,48-74`, `server/src/controllers/adminCatalogController.ts:211-232,358-373`, `client/src/components/admin/PrintManagement.tsx:169-203`, `client/src/components/admin/VariantEditor.tsx:49-74`

### Requirement: F03 Make missing design previews actionable

Design choices SHALL remain identifiable and recoverable when a preview cannot load. Staff MUST see supported formats and replacement guidance.

#### Scenario: Two designs share a title
- **WHEN** a design preview is unavailable and another template has the same title
- **THEN** Broken or slow previews do not collapse choices or substitute unrelated artwork. Two equal titles remain distinguishable by keyboard and screen reader. Valid images recover on URL change.

**Audit reference** — P2 Medium · UI/UX · `client/src/pages/Enquiry.tsx:716-731`, `client/src/components/catalog/ProductImage.tsx:12-38`, `client/src/pages/admin/AdminCatalog.tsx:1110-1120`
