# Storefront experience

## Purpose

Make navigation, home content and product browsing usable across devices and languages.

## ADDED Requirements

### Requirement: H01 Give card galleries a visible keyboard path

A multi-photo product SHALL provide an independently focusable named gallery, visible controls and logical arrow, Home and End navigation without activating the product link.

#### Scenario: Keyboard-only photo review
- **WHEN** a visitor tabs into a card with multiple photographs and navigates in either direction
- **THEN** Keyboard alone reaches each photo and the separate product link. Only that link navigates. Focus remains visible, no nested controls or scrollable-region-focusable failure remains, and one image adds no redundant controls.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/components/catalog/ProductCard.tsx:9-44,53-91,131-145,186`, `client/src/index.css:38-47,729-731`

### Requirement: H02 Separate dot hit areas

Each pagination target SHALL measure at least 24 × 24 CSS pixels with independent non-overlapping hit areas even when indicators must scroll.

#### Scenario: Many photos on a narrow card
- **WHEN** a visitor selects consecutive markers on a phone
- **THEN** Measured targets are at least 24 × 24 for active and inactive states. Each centre selects just one image, even at 320 px with 12 photos and enlarged text.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/components/catalog/ProductCard.tsx:93-105`, `server/src/services/catalogAdminContract.ts:143`

### Requirement: H03 Verify Election posters copy

The approved English category currently labelled “Election Poster” SHALL read “Election posters” wherever its display name is used.

#### Scenario: Confirmed election category
- **WHEN** the intended category ID and existing English values are verified
- **THEN** Home and catalog display “Election posters” for that record if featured. Duplicate, absent or changed records produce no write and a second pass proposes nothing.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

### Requirement: H04 Verify Premium cards copy

The approved English category currently labelled “Premium Card” SHALL read “Premium cards” across category surfaces.

#### Scenario: Confirmed premium category
- **WHEN** the studio verifies the category identity and English source values
- **THEN** Home if featured, catalog and category heading agree on “Premium cards”. No other card or order snapshot changes, and a repeated pass is empty.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

### Requirement: H05 Verify Potli bags copy

The approved English category currently labelled “Potli” SHALL read “Potli bags” wherever its display name is used.

#### Scenario: Confirmed bag category
- **WHEN** a matching product name also exists in the collection
- **THEN** The category and its filter show “Potli bags” without renaming similarly titled products. Unmatched records are reported and a second pass is empty.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `server/src/models/Category.ts:40-55`, `server/src/controllers/catalogController.ts:25-38`, `client/src/pages/Home.tsx:306-342`, `client/src/pages/Catalog.tsx:117-120,143-150`

### Requirement: H06 Clarify the delivery step

The last English ordering step SHALL read “Pick up or receive delivery” with the same meaning in other supported languages.

#### Scenario: Fulfillment choices on home
- **WHEN** a visitor reaches the step currently labelled “Collect or get delivery”
- **THEN** All three locales distinguish pickup and delivery. The new English text fits the final step at phone and desktop widths.

**Audit reference** — P2 Medium · UI/UX · `client/src/pages/Home.tsx:564-585`

### Requirement: H07 Shorten the order history action

The order-history action SHALL read “Track or reorder” in English with equivalent labels in the other supported languages.

#### Scenario: Order history from the ordering guide
- **WHEN** a visitor follows the action previously labelled “Track an order or print again”
- **THEN** Signed-out users can resume order history after login. Signed-in users can reach tracking and start a new order from detail. Empty history offers the catalog.

**Audit reference** — P2 Medium · UI/UX · `client/src/pages/Home.tsx:586-594`, `client/src/pages/CustomerOrders.tsx:52-83,130-135`, `client/src/pages/CustomerOrderDetail.tsx:311-321`

### Requirement: H08 Verify the bridal potli title

The verified product whose name begins “Epics Embroidered Bridal Potli Batwa Bags” SHALL display “Embroidered Bridal Potli Bags” in English.

#### Scenario: Long title with a similar sibling
- **WHEN** the full old name and stable product identity have been confirmed
- **THEN** The correct card and product show the approved short title. A similar product, historical snapshots, SEO overrides, slugs, price and inventory remain unchanged.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `server/src/models/Product.ts:110-124`, `server/src/controllers/catalogController.ts:44-57`, `client/src/components/catalog/ProductCard.tsx:112-118,145-151`, `client/src/pages/Enquiry.tsx:517-521`

### Requirement: H09 Verify the campaign poster title

Only the verified “Poster 1” campaign product SHALL display “Samajwadi Party Campaign Poster” in English.

#### Scenario: Artwork-dependent identification
- **WHEN** the depicted campaign and the product ID are checked alongside similarly named posters
- **THEN** The verified product shows the exact title on both surfaces. A different party, missing image, duplicate title or changed before-value blocks the change and leaves the record untouched.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `server/src/models/Product.ts:110-124`, `server/src/controllers/catalogController.ts:44-57`, `client/src/components/catalog/ProductCard.tsx:112-118,145-151`, `client/src/pages/Enquiry.tsx:517-521`

### Requirement: H10 Choose the correct studio introduction

The shared studio introduction SHALL say “Meet the founder” in English only for a sole confirmed founder and reflect the actual people shown in every locale.

#### Scenario: Vary the studio roster
- **WHEN** the shop shows a founder, a different single person, several people or contact details alone
- **THEN** A verified founder gets the requested title. Multiple people retain “Meet the team”. A portrait failure cannot change the person’s role. Anonymous or empty states use neutral wording or omit the section.

**Audit reference** — P2 Medium · UI/UX · `client/src/pages/Home.tsx:407-458,476-528`, `client/src/pages/ShopInformation.tsx:40-46`, `server/src/models/SiteSettings.ts:69-95`

### Requirement: H11 Keep the chat control clear of search

Studio chat SHALL be available without covering search, navigation or checkout controls during scrolling, zoom or keyboard use.

#### Scenario: Search and floating chat meet
- **WHEN** a configured shop phone enables chat and the category search scrolls into its screen area
- **THEN** At 320, 375, 768 and 1280 px, scrolling or focusing search and opening the soft keyboard leaves both controls reachable with no intersecting hit areas. Check RTL, zoom and safe insets.

**Audit reference** — P2 Medium · UI/UX · `client/src/components/layout/StudioNavigation.tsx:28-60`, `client/src/index.css:393-445`, `client/src/pages/Home.tsx:242-277`, `client/src/pages/Home.css:188-226`

### Requirement: H12 Verify the Premium cards cover

The verified Premium cards category SHALL display a representative approved cover with an intelligible fallback if unavailable.

#### Scenario: Missing or incorrect cover
- **WHEN** the effective category cover, product fallback and local image candidate are examined with and without an available product
- **THEN** The approved category displays its cover after cache refresh. A blank, broken or off-page fallback remains legible and unrelated categories, products and old orders are unchanged.

**Audit reference** — P2 Medium · DATA/CONTENT (DB/CMS) · `client/src/pages/Home.tsx:30-35,213-225,231-239,306-336`, `server/src/controllers/catalogController.ts:25-33,145-168`, `server/src/controllers/adminCatalogController.ts:177-184,358-372`, `client/src/pages/admin/AdminCatalog.tsx:321-331,357-365`

### Requirement: H13 Align card titles, prices and three-item rows

Cards SHALL limit visible titles to two lines, keep prices aligned and fill a three-item desktop row evenly without hiding the full accessible title.

#### Scenario: Products have different name lengths
- **WHEN** three featured cards include short, long and mixed-script titles
- **THEN** One to four items, long Urdu and Hindi names, unavailable stock and area prices align by row without clipping the price. Three fill a wide row evenly. Full names remain available on detail.

**Audit reference** — P2 Medium · UI/UX · `client/src/components/catalog/ProductCard.tsx:132-186`, `client/src/index.css:724-739`, `client/src/pages/Home.css:265-269,436-452`, `client/src/pages/Home.tsx:59-62,385-391`, `client/src/pages/Catalog.tsx:184-187`

### Requirement: H14 Clarify gallery position

Gallery pagination SHALL present 8 CSS pixel marks on a dark translucent pill with a distinct current state available to assistive technology.

#### Scenario: Active photo changes
- **WHEN** a visitor moves between light and dark photos
- **THEN** A light or dark photo retains a distinct current indicator and 8 px marks. One current button follows swipe, keys and click without resizing hit boxes.

**Audit reference** — P2 Medium · UI/UX · `client/src/components/catalog/ProductCard.tsx:93-105`

### Requirement: H15 Style the How to order action

The action in “How to order” SHALL present as a high-contrast cream pill with visible interactive states and unchanged navigation semantics.

#### Scenario: Visitor activates the ordering guide action
- **WHEN** the user focuses or taps the order-history link below the steps
- **THEN** Text contrast reaches 4.5 to 1 and focus contrast 3 to 1. The pill wraps cleanly in all locales, and keyboard activation opens account history.

**Audit reference** — P2 Medium · UI/UX · `client/src/pages/Home.tsx:574-594`, `client/src/pages/Home.css:270-276,309-319,407-423`

### Requirement: H16 Identify footer contact links at rest

Available footer phone and email links SHALL be persistently underlined and retain valid call and email destinations.

#### Scenario: Touch or keyboard contact
- **WHEN** a visitor reaches a footer with zero, one or both contact methods
- **THEN** Both present links are underlined before interaction. Phone-only, email-only, neither, and long mixed-direction values work without empty targets.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/components/layout/MainLayout.tsx:52-65`, `client/src/pages/ShopInformation.tsx:56-64`

### Requirement: H17 Synchronize gallery direction and motion

Gallery movement and current position SHALL follow reading direction and respect reduced motion even after viewport or language changes.

#### Scenario: Right-to-left swipe
- **WHEN** a reader changes to Urdu, swipes one photo and uses the next control
- **THEN** At three photos both directions show the requested image and exactly one current indicator after swipe, key, button, resize and locale switch. Reduced motion produces no animated scroll.

**Audit reference** — P2 Medium · I18N/RTL · `client/src/components/catalog/ProductCard.tsx:32-51,75-90`, `client/src/pages/Home.tsx:616-622`, `client/src/pages/Catalog.tsx:109-114`, `client/src/index.css:38-47`, `client/src/App.tsx:87-100`

### Requirement: H18 Apply the selected language across the storefront

Storefront navigation, public information and collection states SHALL apply the selected locale, consistent text fallback and document direction.

#### Scenario: An override is missing
- **WHEN** an Urdu reader opens the catalog and a policy page with only English content available for part of the page
- **THEN** All three locales persist through reload and direct navigation without hydration warnings. A fixture with blank Urdu and a distinct English override uses the override. Legal fallback, isolated phone numbers and long names read in the intended order.

**Audit reference** — P2 Medium · I18N/RTL · `client/index.html:1-3`, `client/src/lib/studio.ts:12-27`, `client/src/components/layout/StudioNavigation.tsx:5-37`, `client/src/components/layout/MainLayout.tsx:26-75`, `client/src/components/layout/Navbar.tsx:236-261`, `client/src/pages/Catalog.tsx:109-120,169-181`, `client/src/components/catalog/ProductCard.tsx:118-120,147-166`, `client/src/pages/ShopInformation.tsx:16-53`

### Requirement: H20 Increase small menu text contrast

Mobile navigation SHALL meet normal text and essential interface contrast requirements in every interactive state.

#### Scenario: Small menu labels
- **WHEN** the mobile menu opens on its cream background
- **THEN** Normal text reaches 4.5 to 1 and essential non-text controls reach 3 to 1 in each tested state. Record the color pairs.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/components/layout/Navbar.tsx:347-357,374`

### Requirement: H21 Keep mobile navigation reachable at low height

Navigation SHALL remain fully operable within a short viewport and support predictable keyboard dismissal and focus return.

#### Scenario: Short landscape screen
- **WHEN** a visitor opens the navigation and notification controls at high zoom
- **THEN** At 568 × 320 and 200% zoom every action can be reached with touch and keyboard. Escape closes the active layer once and restores visible focus without a trap.

**Audit reference** — P2 Medium · A11Y (WCAG) · `client/src/components/layout/Navbar.tsx:67-90,188-190,325-359,423-452`, `client/src/index.css:393-425`
