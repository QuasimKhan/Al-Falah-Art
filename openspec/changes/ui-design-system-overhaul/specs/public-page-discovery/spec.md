# Public page discovery

## Purpose

Present the studio and its public print catalog accurately to visitors, search engines and link previews without exposing private activity.

Preserve C05 and I07 from [full-site-audit-fixes](../../../full-site-audit-fixes/proposal.md).

## ADDED Requirements

### Requirement: PD01 Consistent public identity

Each public page SHALL present one current title, description, canonical identity, language, social preview and semantic document outline in initial HTML and after navigation.

#### Scenario: Direct, hydrated and client navigation
- **WHEN** a visitor loads Home, a valid category, product or information page, changes filters, follows a historical link or navigates Back
- **THEN** status, canonical URL and existing alias behavior agree. The resolved public page has one main, one h1 and appropriate header, navigation and footer. Open Graph and Twitter metadata match approved visible content without duplicate or stale entries. Missing data uses truthful defaults.

#### Scenario: Language variants
- **WHEN** language changes without a separate crawlable page
- **THEN** document language and direction follow the visible content and no fictitious hreflang URLs are emitted. Separately published localized equivalents require reciprocal self-inclusive alternate links.

#### Scenario: Missing and private pages
- **WHEN** a product is missing, a path is unknown or navigation enters order, tracking, enquiry, authentication or staff screens
- **THEN** missing entities retain a real 404, private and missing responses remain non-indexable, and stale previews, sensitive canonicals, customer data, tokens, proof URLs and catalog structured data are absent.

### Requirement: PD02 Discoverable public URLs

Crawlers SHALL receive valid robots directives and a sitemap of approved indexable pages, with no private or unverified addresses.

#### Scenario: Crawl resources
- **WHEN** a crawler requests /robots.txt and /sitemap.xml on each supported delivery profile
- **THEN** both return 200 with the correct text and XML media types, a public absolute sitemap reference, permitted rendering resources and a deduplicated set of canonical successful public URLs. Filter permutations, drafts, private paths and redirect aliases are excluded.

#### Scenario: Incomplete catalog source
- **WHEN** a public catalog page is unavailable or pagination is incomplete during refresh
- **THEN** a partial or invented list cannot replace a complete approved sitemap, and operators can observe the failed refresh.

### Requirement: PD03 Truthful structured evidence

Public structured data SHALL describe only visible verified identities, navigation and products using safely encoded JSON-LD.

#### Scenario: Studio and breadcrumbs
- **WHEN** a public studio or catalog page has verified business facts and a visible breadcrumb path
- **THEN** a consistent LocalBusiness or Organization identity and ordered BreadcrumbList reference only matching public content and canonical URLs. Missing facts are omitted.

#### Scenario: Offer eligibility
- **WHEN** a Product has a real orderable INR offer, or only a variable quote, unavailable option, unclear unit or missing price
- **THEN** an offer is included only when its amount, quantity, availability and terms agree with the displayed purchase. No invented zero price, rating, review or photo is emitted. Special characters cannot terminate the data block or create additional markup.

### Requirement: PD04 Stable loading and authentic media

Critical content SHALL reserve layout space and be discoverable early. Secondary media SHALL defer without displacing the current task.

#### Scenario: Constrained network
- **WHEN** images and local fonts load slowly, fail, or are served from cache on mobile and desktop
- **THEN** the initial hero or principal product image is eager and high priority when it is the LCP candidate. Offscreen media loads lazily. Reserved frames, matching skeletons and script-safe fallbacks avoid visible jumps or clipped glyphs. Missing or misleading photos are flagged for manual review.

#### Scenario: Performance evidence
- **WHEN** a release is evaluated
- **THEN** comparable lab runs report LCP, layout shifts and interaction diagnostics. Field targets at the 75th percentile are LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.10 by form factor. Unavailable field evidence remains unverified and lab blocking time is never substituted for INP.
