# Studio operations

## Purpose

Support reliable staff queues, catalog editing, settings, stock and proof decisions.

## ADDED Requirements

### Requirement: W01 Restore the legacy enquiry work queue

Staff SHALL be able to find and resolve legacy enquiries from the operations interface without relying on an email link.

#### Scenario: A new legacy enquiry arrives
- **WHEN** an authorized operator has the customer details but no direct link
- **THEN** An authorized user can find a submitted enquiry, open its proof workflow and return to the same page. Old email links still work and customers cannot access the queue.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `client/src/App.tsx:195-227`, `client/src/components/layout/AdminLayout.tsx:19-25`, `client/src/pages/admin/Dashboard.tsx:89-112`, `server/src/routes/enquiryRoutes.ts:20-26`, `server/src/controllers/enquiryController.ts:297-321`, `client/src/pages/admin/EnquiryDetail.tsx:22-41,68`

### Requirement: W02 Complete legacy proof revisions and display answers

Legacy proof review SHALL display structured answers and allow a version-bound revision, replacement and approval cycle.

#### Scenario: Customer requests another proof
- **WHEN** a customer requests changes to an existing proof and staff share a replacement
- **THEN** An older enquiry can request changes, receive version two and approve only version two. Nested fields, false and zero are legible. Stale decisions and closed uploads fail without advancing payment.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/pages/admin/EnquiryDetail.tsx:113-123,160-190`, `server/src/controllers/enquiryController.ts:244-252,337-353,401-418`, `client/src/pages/TrackOrder.tsx:165-205`, `server/src/routes/enquiryRoutes.ts:16-25`, `server/src/models/Enquiry.ts:99-122`

### Requirement: W03 Recover conflicting settings drafts

Settings updates SHALL require the displayed version and provide an explicit conflict resolution path with distinct clear, zero and unchanged semantics.

#### Scenario: Stale delivery settings
- **WHEN** two editors change the delivery ceiling and one saves first
- **THEN** Two sessions cannot silently overwrite. The loser can reconcile without page reload. Blank clears the ceiling, zero persists and a ceiling below the minimum fails inline.

**Audit reference** — P1 High · BUG · `client/src/pages/admin/AdminSettings.tsx:85-147,228-229,727-739`, `server/src/controllers/adminCatalogController.ts:375-392`, `server/src/services/catalogAdminContract.ts:375-426`, `server/src/models/SiteSettings.ts:98-112`

### Requirement: W04 Version actual form changes on the server

A form revision SHALL change exactly once for an effective form change and stay stable for presentation-only edits.

#### Scenario: A category cover changes during checkout
- **WHEN** staff replace a cover or rename a category while an order is being prepared
- **THEN** Rename, cover and no-op edits preserve valid quotes. Changed required fields increment once and stale buyers re-review with compatible answers intact. Old order snapshots stay fixed.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/pages/admin/AdminCatalog.tsx:312-330`, `server/src/services/catalogAdminContract.ts:39-53`, `server/src/controllers/adminCatalogController.ts:117-125`, `server/src/controllers/orderController.ts:278-292,400-413,567-572`

### Requirement: W05 Clear optional product values explicitly

Editors SHALL distinguish unchanged fields from removals, validate the resulting record and explain any lost fulfillment options.

#### Scenario: Removing previously saved values
- **WHEN** staff remove a shipping weight or last product photo and reopen the product
- **THEN** Omitted weight persists, null clears, and weight-based courier without grams is unavailable. Empty gallery removes the cover, category blank still clears, and sizes cannot leave dangling rules.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/pages/admin/AdminCatalog.tsx:283-295,331-359`, `server/src/services/catalogAdminContract.ts:141-143,191-197`, `server/src/controllers/adminCatalogController.ts:137-151,177-184`, `client/src/components/admin/VariantEditor.tsx:96-105`

### Requirement: W06 Support template versions and personalisation

Staff SHALL publish independently versioned templates with validated personalisation fields and preserve prior job references.

#### Scenario: A revised template uses the same code
- **WHEN** a second design file for a product replaces a published template
- **THEN** A second version is selectable with its questions. Existing orders retain version one. Duplicate keys and stale replacements fail before leaving uploads behind.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/components/admin/PrintManagement.tsx:161-205,717-811`, `server/src/models/DesignTemplate.ts:22-36`, `server/src/services/catalogAdminContract.ts:223-254`, `server/src/controllers/catalogController.ts:238-255`, `client/src/pages/Enquiry.tsx:731-746`

### Requirement: W07 Refresh dependent admin and storefront data

Committed operational changes SHALL refresh affected views within the next read even when live updates are unavailable.

#### Scenario: A price or receipt changes in another view
- **WHEN** staff edit a price or record cash before opening a recently viewed dependent screen
- **THEN** With streaming disabled a pricing edit and offline payment update the next quote and customer screens without a hard reload. Unrelated drafts and user scopes are retained.

**Audit reference** — P1 High · BUG · `client/src/components/admin/PrintManagement.tsx:131-158`, `client/src/pages/admin/AdminCatalog.tsx:144-157`, `client/src/pages/admin/AdminSettings.tsx:111-125`, `client/src/pages/admin/AdminOrders.tsx:349-355`, `client/src/lib/liveOrders.ts:5-29`, `client/src/lib/queryClient.ts:12-23`, `client/src/pages/admin/AdminCustomers.tsx:12-21`

### Requirement: W08 Expose complete customer and inventory lists

Staff SHALL reach every matching record through stable bounded pages in tables and selectors.

#### Scenario: Long lists contain tied timestamps
- **WHEN** a customer, product or stock history search matches more than 100 records
- **THEN** Fixtures beyond 100 rows remain reachable without duplicates, including equal timestamps. Search and visibility reset paging and every editor can still select the last product.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `server/src/controllers/customerController.ts:73-87`, `client/src/pages/admin/AdminCustomers.tsx:6-21,43-94`, `server/src/controllers/adminCatalogController.ts:90-94,236-245`, `client/src/components/admin/PrintManagement.tsx:96-128,879-937`, `client/src/pages/admin/AdminCatalog.tsx:406-426`

### Requirement: W09 Make coupon type changes unambiguous

Authorized coupon edits SHALL support compatible limit clearing and explicit discount type changes without modifying redemption history.

#### Scenario: Capped percentage becomes fixed
- **WHEN** staff replace a percentage coupon whose maximum discount is set
- **THEN** A capped percentage converts to a fixed amount and back. Omission keeps compatible limits, null clears allowed ones and reducing the limit below current uses fails without a partial update.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/pages/admin/AdminSettings.tsx:184-225,926-964`, `server/src/services/catalogAdminContract.ts:302-345,471-479`, `server/src/models/Coupon.ts:49-65`, `server/src/controllers/adminCatalogController.ts:117-125,203-209`

### Requirement: W10 Confirm changes that remove live choices

Staff SHALL see the save mode and confirm availability-reducing actions before they affect customers.

#### Scenario: An editor disables a live choice
- **WHEN** staff attempt to deactivate a coupon or the last usable template
- **THEN** Cancel produces no mutation. Confirm sends one versioned change. Last-template consequences are visible before confirmation and failed saves retain the previous active state and draft.

**Audit reference** — P2 Medium · UI/UX · `client/src/components/admin/PrintManagement.tsx:436-441,796-810`, `client/src/components/admin/VariantEditor.tsx:436-444,477-490`, `client/src/pages/admin/AdminSettings.tsx:953-965`

### Requirement: W11 Connect stock adjustments to sellable sizes

Inventory adjustments SHALL identify a valid saleable key or explicitly establish a new one and protect existing holds during key changes.

#### Scenario: A stock name contains a typo
- **WHEN** the selected size uses blue but the proposed adjustment names bleu
- **THEN** A stray key cannot silently create unsellable stock. Valid shared keys, default untracked stock, held stock and intentional first setup work consistently in catalog, quote and reservation.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/components/admin/PrintManagement.tsx:218-228,841-853`, `client/src/components/admin/VariantEditor.tsx:317-331`, `server/src/controllers/adminCatalogController.ts:247-288`, `client/src/lib/catalogPresentation.js:35-53`, `server/src/services/stockReservations.ts:20-32`

### Requirement: W12 Make proof inputs and submitted text accessible

Proof submission controls SHALL have associated accessible names, validation and status. Keyboard users MUST be able to read all submitted content.

#### Scenario: Long brief above the upload form
- **WHEN** staff navigate a long submission and upload a replacement proof without a pointer
- **THEN** Tab, Page Down and Tab reach, scroll and leave long content. Accessible names match both visible labels and file rejection is announced. Short content adds no redundant tab stop.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/pages/admin/EnquiryDetail.tsx:112-124,183-201`, `client/src/components/ArtworkPreview.tsx:63-98`
