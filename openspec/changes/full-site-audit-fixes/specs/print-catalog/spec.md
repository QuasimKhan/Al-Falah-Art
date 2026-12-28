# Print catalog

## Purpose

Publish routable, versioned catalog data with consistent dimensions and rates.

## ADDED Requirements

### Requirement: C01 Prevent lost catalog edits

Each change to an editable record SHALL be conditional on its displayed revision. A conflict MUST preserve unsaved work and identify the newer version.

#### Scenario: Competing title and price edits
- **WHEN** one editor saves prices while another changes the title on an older copy
- **THEN** Concurrent prices, categories, gallery, sample, template and coupon edits produce one winner and a preserved conflicting draft. Stale hide and delete cannot remove a newer change.

**Audit reference** — P0 Critical · BUG · `server/src/controllers/adminCatalogController.ts:83-134`, `server/src/models/Product.ts:110-153`, `server/src/models/Category.ts:58-64`, `client/src/pages/admin/AdminCatalog.tsx:283-365`, `client/src/components/admin/VariantEditor.tsx:90-107`, `client/src/components/admin/PrintManagement.tsx:147-158`

### Requirement: C02 Preserve multilingual question labels

Editing a question or changing inheritance SHALL preserve independent translations, field identities and validation rules unless explicitly discarded.

#### Scenario: Multilingual field edited in English
- **WHEN** an editor changes one label or switches between inherited and product-specific forms
- **THEN** Editing one language preserves the others, IDs, rules and options. Switching modes and cancelling is lossless. Saved fields render in all three languages.

**Audit reference** — P0 Critical · BUG · `client/src/components/admin/VariantEditor.tsx:181-209,95-105`, `server/src/services/customFormSchema.ts:3-16`, `client/src/components/forms/FormSchemaRenderer.js:3-13`

### Requirement: C03 Align quantity range validation across editors

Published tiers SHALL cover their declared interval exactly once using inclusive endpoints and common limits for every editor and writer.

#### Scenario: A missing quantity between two tiers
- **WHEN** staff save tiers covering 1 through 9 and 11 onward
- **THEN** Adjacent 9/10 works. Reversed, overlapping, open middle and skipped 10 fail at the offending row. Eleven valid rows round-trip and legacy gaps never invent a price.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/components/admin/pricingSlabs.js:5-21`, `client/src/components/admin/PricingSlabEditor.tsx:14-31`, `client/src/components/admin/VariantEditor.tsx:449-469`, `server/src/services/catalogAdminContract.ts:67-88,134-137`, `server/src/models/Product.ts:159-175`, `server/src/services/orderPricing.ts:59-63`, `docs/ADMIN_CATALOG_API.md:19`

### Requirement: C04 Select a billable fitting sheet

Custom sheet pricing SHALL use the smallest compatible fitting sheet with a valid rate for the requested quantity and disclose its billable size and stock requirement.

#### Scenario: A smaller sheet has a higher minimum
- **WHEN** one 11 × 17 inch copy fits a 12 × 18 sheet starting at ten copies and an 18 × 24 sheet starting at one
- **THEN** One copy selects the eligible larger sheet, ten select the smaller. Test equal areas, rotate disabled, unsupported sizes, invalid rate chains, two decimal places and stock on the billed row. No silent stock substitution.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `server/src/services/variants.ts:31-60`, `server/src/services/catalogAdminContract.ts:144-164`, `client/src/components/checkout/SizePicker.tsx:65-108`, `client/src/pages/Enquiry.tsx:573-592`, `shared/print.d.ts:2-31`

### Requirement: C05 Publish routable catalog canonical links

Every generated canonical and historical collection link SHALL resolve to an equivalent public view across direct loads and navigation.

#### Scenario: Category or sample opened directly
- **WHEN** a visitor follows a category or sample metadata URL or a retired gallery link
- **THEN** Every emitted canonical resolves to the same public entity before and after hydration. Unicode slugs, trailing slashes and old links work. Irrelevant tracking and sort parameters stay out of canonicals.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `server/src/controllers/catalogController.ts:23-40,76-88`, `client/src/App.tsx:159-175`, `client/src/pages/Catalog.tsx:86-105`, `client/server.mjs:32-36,111-135`, `client/src/lib/catalogPresentation.js:3-15`

### Requirement: C06 Carry catalog choices through navigation

Catalog navigation SHALL preserve safe filters, order intent, quantity and supported design choices without silently changing a job.

#### Scenario: Return to a filtered collection
- **WHEN** a buyer opens a custom item or sample from a filtered catalog and goes back or cancels
- **THEN** Back and cancel restore the same catalog. Aliases retain intent. Unrelated sample IDs never attach, unsupported sample links explain the fallback, and an explicit reorder wins over an old draft.

**Audit reference** — P1 High · BROKEN-LINK/REDIRECT · `client/src/components/catalog/ProductCard.tsx:112-135`, `client/src/pages/Catalog.tsx:42-49,96-106`, `client/src/pages/Enquiry.tsx:62-91,164-172,464-469`, `client/src/lib/catalogPresentation.js:3-15`, `server/src/controllers/orderController.ts:348-360`

### Requirement: C07 Keep pagination consistent on reload and filtering

Each collection page SHALL belong to one validated filter and ordering. Results, loading, errors and retry MUST stay scoped to that selection.

#### Scenario: Late results after a filter change
- **WHEN** page two for filter A fails after the visitor has chosen filter B
- **THEN** Changing filters during either success or failure leaves B clean. Refresh after a name change yields unique IDs in order. Invalid cursor or sort can recover without editing the URL.

**Audit reference** — P1 High · BUG · `client/src/pages/Catalog.tsx:48-85,175-245`, `server/src/services/catalogReadContract.ts:26-47`, `server/src/controllers/catalogController.ts:145-165`, `server/src/models/Product.ts:155-157`

### Requirement: C08 Align public wire shapes with stored variants

Category and variant responses SHALL consistently represent translations, form revisions and open-ended tiers across direct reads and initial page data.

#### Scenario: An open-ended variant is published
- **WHEN** a category has localized descriptions and questions and the final tier omits its upper quantity
- **THEN** Read and hydrated category fixtures preserve all three fields. A tier saved without an upper bound arrives as null, with identical first and final quantity behavior in both clients.

**Audit reference** — P1 High · CONTRACT-MISMATCH · `client/src/lib/catalog.ts:10-30,46-53`, `server/src/controllers/catalogController.ts:25-40,44-58`, `server/src/models/Product.ts:128-134`, `server/src/services/catalogAdminContract.ts:54-60,126-134`, `shared/print.d.ts:2-17`
