# Print files

## Purpose

Keep artwork, proofs and receipt downloads usable and private across mobile and desktop browsers.

## ADDED Requirements

### Requirement: Validated media
Customer attachments, corrections, private templates and proofs SHALL accept PDF, JPEG, PNG and WebP. The browser and server MUST enforce applicable size, count and type limits. The server MUST check contents, reject corrupted files and enforce configured image resolution. Public product photos and logos SHALL accept supported image formats only.

#### Scenario: Upload limits
- **WHEN** a customer selects six attachments, an individual file over 20 MB, an empty file, a renamed unsupported file or invalid WebP
- **THEN** the user sees an actionable error, the current draft remains available and the rejected upload creates no order or private asset

#### Scenario: Private delivery
- **WHEN** a customer uploads a valid WebP or a designer shares a PDF
- **THEN** the interface shows upload progress, authorized viewers can open the file and unauthorized viewers cannot retrieve it through public catalog links

### Requirement: Format-aware viewing
PDF files and generated receipts SHALL use a document card or embedded viewer with “View in New Tab” and “Download”. Images SHALL use thumbnail previews with accessible fallbacks. Downloads MUST use safe filenames and matching content types.

#### Scenario: Preview fails
- **WHEN** an image fails to decode, the browser cannot display a PDF or a signed link expires
- **THEN** the user sees an explanation and a permitted retry, renewed link or download option without a broken image or loss of order history
