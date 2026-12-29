# Design

## Context

The [measured baseline and prior work](proposal.md#merged-audit) describe commit `22f39f2`. At that point Home had a second palette and Google served the Indic fonts. The approved implementation uses the existing Tailwind 4 Vite plugin, the CSS bridge in `client/src/index.css` and local fonts. See the [verification record](#implementation-and-verification) for the implemented scope and open release checks.

## Goals / Non-Goals

Give a visitor one reliable way to compare a printed item, understand what is payable and approve the exact proof. Give staff the same typography, feedback and interaction conventions with compact, legible lists. Use real studio photography, paper margins and clear edges. Reserve the invitation serif for the mark and editorial titles. Give work queues a quieter sans-serif hierarchy.

Preserve the existing locale and content sources, quote and fulfillment decisions, private/public boundary, routes, stock availability, return paths and staff permissions. No standalone cart, fabricated photography or ratings, new analytics view, theme switcher, translation service, provider changes or backend work. Staff chrome currently uses English. Make it direction-safe, translate shared controls from existing dictionaries, and explicitly label remaining English regions. New staff translations require reviewed strings.

## Decisions

### 1. One token source

Use `client/src/index.css` as the sole definition site. Reference semantic roles in plain CSS and generated utilities. Keep `Home.css` for page composition only. No duplicated JS palette, Tailwind configuration file or feature-specific scale. Local coordinates for an illustration, aspect ratios, measured sticky offsets and safe insets are geometry, outside spacing tokens. Retain artwork colors inside the mark and actual creative work. Retire redundant dark variants once verified unused, without introducing an untested theme.

```css
:root {
  --background: #FBF8F2;
  --card: #FFFDF9;
  --popover: #FFFFFF;
  --foreground: #29231F;
  --muted-foreground: #5C5048;
  --primary: #7C2638;
  --primary-hover: #641C30;
  --primary-foreground: #FFF9EF;
  --inverse: #4C1827;
  --inverse-secondary: #E1CDC1;
  --secondary: #F5E9DB;
  --secondary-foreground: var(--primary);
  --muted: #EDE4DA;
  --card-foreground: var(--foreground);
  --popover-foreground: var(--foreground);
  --accent: var(--secondary);
  --accent-foreground: var(--foreground);
  --border: #E1CDC1;
  --input: #766257;
  --ring: var(--primary);
  --success: #20563F;
  --success-surface: #E2F3EA;
  --warning: #764600;
  --warning-surface: #FFF2DA;
  --destructive: #9B2430;
  --danger-surface: #FCE9E9;
  --info: #205576;
  --info-surface: #E5F1FA;
  --rail: #140F13C9;
  --scrim: rgb(41 35 31 / 52%);

  --unit: 0.25rem;
  --control-min: 2.75rem;
  --control-main: 3rem;
  --gutter: 1rem;
  --section: 2rem;
  --pad-card: 1rem;
  --measure: 65ch;
  --shop-width: 80rem;
  --order-width: 70rem;
  --staff-width: 80rem;
  --radius: 0.75rem;
  --round-small: 0.25rem;
  --round-field: 0.5rem;
  --round-sheet: 1rem;
  --round-pill: 9999px;
  --float-shadow: 0 4px 16px rgb(41 35 31 / 12%);
  --overlay-shadow: 0 12px 32px rgb(41 35 31 / 18%);
  --fast: 150ms;
  --normal: 200ms;
  --sheet-time: 250ms;
  --ease-out-studio: cubic-bezier(.2,0,0,1);
  --layer-base: 0;
  --layer-content: 10;
  --layer-sticky: 20;
  --layer-action: 30;
  --layer-chat: 35;
  --layer-menu: 40;
  --layer-dialog: 50;
  --layer-confirm: 60;
  --layer-toast: 70;
}
@media (min-width: 48rem) {
  :root { --gutter: 1.5rem; --section: 3rem; --pad-card: 1.25rem; }
}
@media (min-width: 64rem) {
  :root { --gutter: 2rem; --section: 4rem; --pad-card: 1.5rem; }
}
@theme inline {
  --spacing: var(--unit);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-hover: var(--primary-hover);
  --color-inverse: var(--inverse);
  --color-success: var(--success);
  --color-success-surface: var(--success-surface);
  --color-warning: var(--warning);
  --color-warning-surface: var(--warning-surface);
  --color-danger: var(--destructive);
  --color-danger-surface: var(--danger-surface);
  --color-info: var(--info);
  --color-info-surface: var(--info-surface);
  --radius-sm: var(--round-small);
  --radius-md: var(--round-field);
  --radius-lg: var(--radius);
  --radius-xl: var(--round-sheet);
  --shadow-float: var(--float-shadow);
  --shadow-overlay: var(--overlay-shadow);
}
```

Merge the example into the existing bridge. Preserve one-to-one aliases for card, secondary, muted, destructive, popover, accent, input, border and ring plus corresponding foreground roles. Map sidebar roles to inverse and inverse text. Deprecate generated oversized radius multipliers. Reference layers via named utilities or `z-(--layer-chat)`. Migrate `.primary` and `.secondary` by alias first, then replace page-specific controls. Enforce with a scoped check on new style literals, exempting approved artwork and true media geometry.

### 2. Contrast proof

Ratios are calculated for the **proposed** sRGB pairs, shown to two decimals. Linearize channels using the 0.04045 breakpoint, weight R/G/B by 0.2126/0.7152/0.0722 and divide lighter luminance plus 0.05 by darker plus 0.05. Composite alpha before linearizing. Judge unrounded values. Recheck actual computed and composited surfaces in the browser, including hover, disabled, focus and forced colors. The project applies the same floor to disabled controls, exceeding the inactive-control exception in [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).

| Role | Foreground / background | Contrast |
| --- | --- | --- |
| Ink on paper / card | `#29231F` on `#FBF8F2` / `#FFFDF9` | 14.63 / 15.26 |
| Muted on paper / card | `#5C5048` on `#FBF8F2` / `#FFFDF9` | 7.35 / 7.67 |
| Placeholder on white / cream | `#5C5048` at full opacity on `#FFFFFF` / `#F5E9DB` | 7.79 / 6.51 |
| Input edge on white / paper / cream | `#766257` on `#FFFFFF` / `#FBF8F2` / `#F5E9DB` | 5.75 / 5.42 / 4.80 |
| Disabled foreground / boundary | `#5C5048` / `#766257` on `#EDE4DA` | 6.20 / 4.57 |
| Price, link and focus on paper | `#7C2638` on `#FBF8F2` | 9.04 |
| Primary default / hover / pressed | `#FFF9EF` on `#7C2638` / `#641C30` / `#4C1827` | 9.15 / 11.45 / 13.66 |
| Wine section text / muted text | `#FFF9EF` / `#E1CDC1` on `#4C1827` | 13.66 / 9.34 |
| Cream pill on dark wine | `#7C2638` on `#F5E9DB`, pill against `#4C1827` | 8.01 / 11.97 |
| Success / warning badges | `#20563F` on `#E2F3EA` / `#764600` on `#FFF2DA` | 7.40 / 7.17 |
| Danger / info badges | `#9B2430` on `#FCE9E9` / `#205576` on `#E5F1FA` | 6.68 / 6.98 |
| Danger / WhatsApp fills | `#FFFFFF` on `#9B2430` / `#20563F` | 7.81 / 8.52 |
| Gallery indicator | White on `#140F13C9` over white, brightest resulting backing ≈ `#464245` | 9.88 |

Use a full white outline for inactive dots and a solid disk for current, plus a readable position. The pale decorative border cannot identify fields. Focus uses a 2 px contrasting gap plus a 3 px outer ring, wine on light, ivory on dark, dual opaque colors over photos. In forced colors use system outlines. Never fade the entire button or place essential copy directly on photography.

### 3. Script and type system

Keep the existing local Latin families. Use Cormorant Garamond Variable 600 for public display, Geist Variable 400/500/600 for interface, figures and staff headings. Retain the editorial italic only where the actual face is available. Use Noto Sans Devanagari for Hindi and Noto Nastaliq Urdu for Urdu at supported weights. A technical fallback is a tested system face with script coverage. Use Latin UI glyphs for ASCII and isolated INR. Do not apply Latin uppercase, negative tracking or synthetic italic to complex scripts.

Self-host licensed WOFF2 subsets preserving shaping tables, marks, punctuation, rupee coverage and mixed-script fallback. Keep license notices and verify file weights. Use `font-display: swap` and measured fallback `size-adjust`, `ascent-override`, `descent-override` and `line-gap-override` per face where supported. Derive metrics from the chosen files and target fallbacks. Reserve line boxes even before load. Only preload the critical known face for initial content with matching URL/type/crossorigin. Use script Unicode ranges and test cold, warm and denied fonts before removing Google links. Target zero font-attributed layout shift, with measured release evidence.

Each size below is a CSS custom property bridged to a semantic Tailwind `--text-*` utility with its unitless `--text-*--line-height`. Set the appropriate leading on the consuming element via `:lang(hi)` and `:lang(ur)`, including nested elements, inputs and portals. Avoid fixed line-height utilities overriding these values.

| Role | Fluid size | Weight | Leading en / hi / ur |
| --- | --- | --- | --- |
| display | `clamp(2.5rem,1.5rem + 4vw,5rem)` | 600 | 1.12 / 1.50 / 2.10 |
| h1 | `clamp(1.875rem,1.5rem + 1.6vw,3rem)` | 600 | 1.20 / 1.55 / 2.15 |
| h2 | `clamp(1.5rem,1.25rem + 1.2vw,2.25rem)` | 600 | 1.25 / 1.55 / 2.15 |
| h3 | `clamp(1.25rem,1.1rem + .65vw,1.5rem)` | 600 | 1.35 / 1.65 / 2.20 |
| h4 | `clamp(1.0625rem,1rem + .3vw,1.25rem)` | 600 | 1.40 / 1.65 / 2.20 |
| body | `clamp(1rem,.95rem + .25vw,1.125rem)` | 400 | 1.55 / 1.70 / 2.25 |
| small | `clamp(.875rem,.83rem + .22vw,1rem)` | 400 | 1.50 / 1.70 / 2.25 |
| caption | `clamp(.8125rem,.78rem + .15vw,.875rem)` | 500 | 1.50 / 1.70 / 2.25 |
| label | `clamp(.875rem,.83rem + .22vw,1rem)` | 500 | 1.45 / 1.65 / 2.20 |
| price | `clamp(1rem,.9rem + .5vw,1.375rem)` | 600 | 1.35 / 1.65 / 2.20 |

Store size values once as `--type-display` through `--type-price` and bridge, for example `--text-price: var(--type-price)`. Respect root scaling. Use a 1rem minimum for localized Urdu captions, ordinary entry controls and small mobile inputs with an absolute 16 px floor. Cap long prose at 65ch. At tight widths lower the heading role’s fluid maximum before changing leading. Use the dedicated role independent of heading semantics.

Set document `lang` and `dir` from the rendered locale. Keep the SSR default and first hydration consistent, then apply the existing stored choice. Explicitly tag fallback legal text and English staff regions. Carry locale and direction into portal roots. Use `dir="auto"` for unknown names and briefs, honor per-field overrides, and isolate phones, references, dimensions, quantities and formatted money in `bdi dir="ltr"` with `font-variant-numeric: tabular-nums lining-nums`. Keep the existing en-IN formatter and amount source. Wrap the whole unit or minimum on its own line before breaking the amount. Use logical start/end alignment, margin, padding, borders and insets. Mirror direction-bearing arrows only, never photos, logos, numerals, phone or upload symbols. Physical coordinates stay valid for centered overlays and measured rail distances.

### 4. Layout, spacing and interaction layers

Use 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 and 80 px equivalents at the default root. Use 4–8 within a label group, 12–16 between related controls, 24 between groups. Thin rules and focus outlines are separate from spacing. Mobile / tablet / desktop gutters are 16 / 24 / 32, section spacing 32 / 48 / 64, normal panel padding 16 / 20 / 24. Narrow product cards use 12. Center the 1280 px shop, 1120 px order and 1280 px staff regions within their available space, excluding the desktop staff rail. Login caps at 448 px, reading forms at 640 px. Collapse split views when either pane cannot hold readable labels and unbroken amounts.

Use 4 px corners for tags, 8 for controls, 12 for cards and 16 for sheets. Pills identify the headline action or state. Use a single surface with whitespace or rules inside. Default flat elevation, float shadow for menus, overlay shadow for modal surfaces. No shadow stack inside a list. Use 48 px primary and 44 px minimum touch controls, including icon wrappers. Compact discrete controls must retain independent 24 × 24 CSS px boxes. Keep true inline prose links distinguishable and spaced per [WCAG target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

| Layer | Owner | Constraints |
| --- | --- | --- |
| 0–10 | Documents, panels, gallery controls | Isolate gallery internals. Avoid transforms on page shells. |
| 20–30 | Header, table heads, dock, sticky totals, save bars | Header at 20. Actions at 30. One measured bottom stack per shell. |
| 35 | WhatsApp | Logical inline end above occupied space, only where already eligible. |
| 40 | Menus, alerts, select lists, popovers | One expanded peer per trigger group. Portal outside clipped headers. |
| 50 | Modal or drawer | Backdrop within owning layer. Underlying content inert. |
| 60 | Confirmation | Owns Escape, focus and dismissal until resolved. |
| 70 | Status toast | No blanket pointer capture or focus takeover. Announce inside active surface. |

The native dialog top layer outranks all ordinary z-index values. Put owned menus, confirmations and status regions inside that top-layer host or use one coherent portal stack. A z-index increase on the body cannot cross the boundary. Only one system locks the document. Keep top-level containers free from accidental stacking contexts.

Measure the rendered dock and action heights, including wrapped Urdu. Track changes with one batched observer per shell. Reserve the sum of visible bar heights, a single `env(safe-area-inset-bottom, 0px)` and 16 px breathing room in content end padding and scroll padding. Include the header clearance at block start. Position the save bar above staff navigation. Set dialog bounds from available dynamic viewport height and respond to visual viewport changes while typing. Move actions in flow when space is short. Focused content scrolls only as needed. Avoid keyboard-driven recenter loops.

### 5. Component contracts

**Shared actions.** Primary wine for the next step, secondary cream with visible edge, ghost for utility, danger red with explicit verb and consequence, pill for a deliberate CTA. Links navigate, buttons act. Use Lucide at 20 px and stroke 1.75 for ordinary actions, 16 for compact inline decoration, 24 for prominent controls. Hide decorative icons, name icon-only targets in the active language. Let text wrap. Disabled surfaces keep opaque type and a reason. Loading keeps the same width or a reserved minimum, accessible name, busy state and a single pending guard for pointer, key and form submission. Never depend on pointer-events alone.

**Input and feedback.** Use native controls and the installed wrappers. Supply stable IDs, linked labels, name, appropriate type, input mode, autocomplete and instructions. Retain paste and direction switching. Connect persistent inline errors with `aria-invalid` and `aria-describedby`. On invalid submission expand the right group, focus the first invalid field and link an error summary when needed. Correct one field without clearing others. A pre-mounted polite status announces loading and saved changes. Critical errors persist near the action. Optional success toast pauses on focus or hover, can be dismissed and never owns an essential recovery step. Pair badge color with text and shape. Preserve existing domain confirmation language.

**Dialog and drawer.** Prefer the existing native semantics for print preview. Consolidate application overlays behind one owned interface using the installed Base UI dialog where needed. Retire the unreferenced custom trap or adapt its public props, without maintaining parallel listeners. Open on an explicit trigger, remember it and the route, assign an accessible title and focus the first useful or least destructive control. Use an internally scrolling body with contained overscroll. Tab wraps both ways. Escape dismisses only the top layer. Backdrop closes only clean, non-destructive surfaces. A dirty close requests confirmation. Cancel returns to the field. During an irreversible pending request offer status and a safe exit or outcome check. Dismissal never reports that a server action was canceled.

For an adapter without a platform lock, record the original styles, scrollbar compensation and position **once** on transition from zero owners. Register an idempotent release per instance. Release in effect cleanup on close, route/key replacement, Back, error or unmount, in any order. On final release restore exact originals, clear inert state, remove listeners and restore focus without scrolling if the trigger is still present. Otherwise focus the destination heading. Never overwrite a remaining owner’s lock or restore a removed parent. If the primitive already manages this, use its lifecycle and test it without a second lock.

**Request states.** Keep the existing query keys, guards, revision checks and server decisions. Use the current operation’s identity so an older reply or `finally` cannot clear a newer pending state.

| State | Presentation | Exit |
| --- | --- | --- |
| Initial / waiting | Named skeleton matching loaded geometry, no shimmer required | Data, empty result or one actionable failure |
| Ready / refreshing | Retain usable data with a refresh cue. Flag stale values. | Replace on current success, keep filters on failure |
| Editing / invalid | Distinguish dirty, saved and invalid. Show errors in place. | Correct, discard explicitly or submit once |
| Submitting | Lock before the first await. Reveal upload progress if available. | Release transient state in guarded `finally` or equivalent settled callback |
| Definite failure / aborted read | Preserve input. Ignore stale abort results. Offer Retry or reconnect. | Retry same filters or leave safely |
| Ambiguous write / timeout | Explain that outcome is unknown. Preserve existing reference and reconciliation path. | Check outcome before any permitted retry. Never unlock an unsafe financial action. |
| Offline / expired / render failure | Offline retry, existing sign-in return or resettable route fallback as appropriate | No redirect loop, phantom success or leaked scroll lock |

Optimistic presentation is limited to reversible local selection. Do not show saved, sent, paid, approved or available based on pending writes. Reject malformed optional storage, survive denied reads/writes and retain the existing recovery rules. Do not add private drafts to persistent storage.

**Storefront and account.** A visible skip link on focus targets the sole main. Menu and unread updates close each other. Preserve current scrollable low-height navigation. Keep the studio name legible and give the search label, sort and reset the same alignment. In a zero-result state show “No prints match your search” with “Clear search”. For a failed read use “Couldn’t load prints” with “Retry”. Translate complete phrases through the current locale mechanism. Preserve reviewed policy fallback with the source language tagged. Keep tel and mailto underlined, omit absent fields and retain the physical studio details from approved settings.

Use a floating WhatsApp enhancement only with demonstrated clearance. Retain H11’s in-flow link when a field is active, a bar would overlap content or the viewport is short. Suppress the floating control in dialogs and on product, enquiry, account and staff routes. Preserve the existing target builder and no private data in chat links.

**Card and gallery.** A row stretches to the tallest sibling. Reserve two lines of title at the active script leading, protect outer ink with block padding and provide the full text on the linked detail page. Separate flexible copy from a two-track price footer. The top holds amount or availability, the second terms and minimum. Keep an empty second track when appropriate. Use start alignment within each track. Default two columns when both can fit, otherwise one. A single item is bounded. For wide 3/4-item collections use equal thirds/quarters when the available pane allows, otherwise 2×2 for four. Preserve the narrow Home rail and its visible continuation. No global horizontal clipping.

Keep the 5:4 product frame with contain for artwork and 5:3 detail preview. Show full invitation edges. No photos or failed URLs use a neutral named fallback in the same box. One distinct image has no rail. For two or more keep a separately named region, a sibling product link, visible keyboard focus, arrows, swipe and a scrollable dot strip. Position “Photo 2 of 12” is localized and announced once. Keep one current marker. Center only the relevant rail. Home/End select first/last. Horizontal arrows reverse in Urdu. Preserve selection on resize and clamp after removal. Keep thumbnail selection in detail distinct from checkout options.

**Order and proof.** Maintain the four existing steps and signed-out Google entry. Show selected print, unit basis, minimum, quantity, delivery, total, advance and due in a consistent order from existing data. Surface edit links at review. Keep invalid or stale estimates ineligible for ordering. The content preview must remain distinct from the studio proof. In history, detail and tracking, prioritize current status, next action, proof version, confirmation and revision feedback. Keep historical names verbatim. Show balances, receipts, private-file failure recovery and reorder where already available. No changes to payment or access decisions.

**Staff.** Use 2×2 shortcuts at compact widths, four across where they fit. Retain eight queue links and independent legacy access. Lead with job, customer, status, due and next action. Use semantic tables with caption, scoped headers, aligned figures and accessible pagination. Keep existing server filters, URL state and loaded counts. Only use sort buttons with `aria-sort` for supported orderings. Never imply a partial page is the full sorted catalog. At compact widths use labeled rows with secondary detail disclosure, or a named focusable overflow region with a visible continuation cue. Remove redundant tab stops when scrolling is unnecessary. Keep actionable states distinct from an empty queue.

Group settings by save scope, distinguish auto-saving selectors from manual drafts before edits, and use sticky actions only inside their owning editor. Protect dirty state on switches, links, browser Back and close. Use the existing router’s supported mechanisms with native unload warning as a last resort for real dirty documents. Do not intercept unrelated navigation or install permanent history traps. Preserve comparison, discard and reapply, without bypassing existing confirmations. Keep A4 job-sheet print rules isolated from screen tokens. Maintain the current upload accept list and limits. Repeat existing recommendations beside create and edit controls (category 1200×800, product 1200×900 or 1000×1000). Preview actual card, gallery and narrow/wide hero crops. Explain saved versus pending files, retry and replacement. Never publish a placeholder as a product photo.

### 6. Motion

Use 150 ms for small feedback, 200 ms for a menu or dialog, at most 250 ms for a sheet. Only opacity and transform transition. Avoid entry motion for frequent data refreshes, infinite indicators, height animations, whole-card scale and transition-all. Keep a static selected marker and explicit busy wording. Interruption must settle to the latest state. Under `@media (prefers-reduced-motion: reduce)` remove nonessential transforms, animations and transitions, including press and hover effects. Use the existing JS motion preference for immediate scrolling and respond to changes. Cleanup must never wait for animation completion.

### 7. Public metadata and loading architecture

Use one pure route descriptor fed by the same confirmed public content for `renderer.mjs`, `ssrDocument.js` and client navigation via `metadata.ts`. Keep `routePolicy.js` and existing public origin and canonical helpers authoritative. Compute title and suffix once. Escape attributes and text, serialize structured data with script-safe escaping including `<`, remove prior owned tags on navigation and do not embed session state. Do not rely on a client effect to repair initial HTML. Retain SSR status, private no-store and noindex headers and alias behavior. Separately verify the chosen host actually runs the renderer as flagged in I01/I07.

| Route | Title and description source | Canonical and structured output |
| --- | --- | --- |
| `/` and `/about` | Approved shop, printing services and local detail, unique summary on each | Root or About. One stable Organization ID, use LocalBusiness when verified location data is sufficient. Reference the same identity on both. |
| `/catalog` and valid `?category=` | Catalog or localized category name, relevant visible selection guidance | Existing category canonical, remove search, sort, cursor and tracking noise. BreadcrumbList for visible hierarchy. |
| `/products/:slug` | Public metadata, then displayed product and actual description. Handle absent metadata. | Valid public slug or existing ID fallback, Product and visible breadcrumbs. Include real orderable Offers only. |
| `/privacy`, `/terms`, `/shipping`, `/refunds` | Current information-page titles and descriptions | Own clean URL. No offer markup. |
| `/offers`, `/gallery`, sample and category aliases | Existing redirect resolution | Final public destination only. No sitemap aliases. |
| `/enquiry`, `/account/*`, `/track/*`, `/admin` and descendants, missing or unavailable pages | Generic route-specific accessible title and safe description without personal values | Keep noindex on private/error responses. Omit private canonicals and all shared/public previews there. Preserve real 404 and temporary failure behavior. |

For public pages set unique title, description, canonical, `og:title`, `og:description`, `og:type`, `og:url`, locale, approved absolute image and alt when available, equivalent Twitter title, description, card, image and alt. Use a text-capable summary when there is no verified image. No fabricated social account or photo. Publish reciprocal, self-inclusive `hreflang` and an appropriate default only for stable, separately crawlable, translated equivalents. One URL with stored language preference gets no fictitious siblings. See [localized page guidance](https://developers.google.com/search/docs/specialty/international/localized-versions).

Build Schema.org JSON-LD from an allowlist. Include only confirmed trading name, URL, address, phone, hours, logo and approved imagery. Never infer founder identity from a portrait. Use canonical visible breadcrumb names, absolute links and consecutive positions. For [product markup](https://developers.google.com/search/docs/appearance/structured-data/product-snippet), use actual visible, orderable INR amount and availability with matching minimum and unit. A per-square-foot rate or tier teaser must never imply a complete order price. If terms are ambiguous, omit the offer and accept reduced rich-result eligibility. Never substitute advance, discount, a missing price, review or rating. No private URLs, stale stock claims or marketing guesses.

Handle `/robots.txt` and `/sitemap.xml` before the HTML catch-all in the client delivery layer. Serve UTF-8 text/plain and application/xml, absolute sitemap URL and canonical HTTPS loc entries. Allow rendering assets and crawling necessary for noindex evaluation. Robots rules are separate from access control. Generate from approved fixed pages and complete, paginated public catalog reads using existing contracts. Deduplicate, escape XML, exclude noncanonical, missing, private or disabled pages, and use lastmod only when trustworthy. Refresh out of the request-critical path, retain a known-good complete snapshot on upstream failure or return a retryable unavailable response if none exists. Verify static versus SSR host behavior before delivery. No backend route or deployment edits.

Use exactly one visible main and h1 per settled screen. Public navigation and footer remain landmarks. Label staff navigation, tables and dialog titles. Hero already has dimensions, responsive selection and high priority. Preserve that, reserve custom image crops and make the actual leading product image eager when it is the LCP candidate. Keep offscreen slides and secondary imagery lazy. Give every image dimensions or an intrinsic aspect frame, meaningful alt or empty alt when redundant. Use approved crops and sizes. Limit preload to an actual critical source. Profile the initial entry, defer noncritical features and keep staff lazy chunks out of the shopping path. Batch slider geometry reads, avoid synchronous read/write loops and test rapidly changing filters.

Use the [Core Web Vitals field thresholds](https://web.dev/articles/vitals) at p75 by device class. LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.10. Record available field data separately from three comparable mobile and desktop built-renderer runs per representative route. Compare median and range, trace LCP discovery, long interactions and individual shift sources, and target zero font, skeleton and missing-image shifts. Use lab TBT for diagnostics only. Recheck field evidence after enough visits, with unknowns clearly labeled.

## Risks / Trade-offs

- **A script-safe field can increase height.** Reflow surrounding actions and recompute clearances. Never shrink text to fit a fixed line.
- **Ordinary portals can sit below native dialogs.** Keep child interaction surfaces with the active host. Exercise nested teardown and print preview.
- **Global tokens can alter the whole site.** Migrate aliases first, then one family at a time. Detect drift with fixture comparisons and bundle reports.
- **A destructive guard can cause a navigation loop.** Scope to dirty editors and test stay, discard, confirmed save, Back and forced expiry.
- **Discovery can advertise a false offer or private link.** Fail closed on missing facts, compare visible content and parse initial and hydrated head output. No guessed fields.

## Migration Plan

Follow the approved [ordered checklist](tasks.md). Reproduce the baseline and run the relevant Phase 6 checks for every slice. Keep CSS aliases until the final consumer switches. Compare source, rendered behavior and outgoing fixture requests before accepting each change. Roll back a failed slice with its client, SSR and asset versions together. Preserve existing records, drafts, receipt references and content decisions. Deployment, publishing artwork, resolving TS5101 outside this scope and archiving remain separate decisions.

## Implementation and verification

Reviewed 28–29 December 2026 on `feat/ui-design-system-v2`. The audit in the proposal is the before state. The checklist tracks implementation against that baseline. Testing used disposable copies of the client, synthetic responses and loopback-only browser traffic. No connected services, real orders, uploads or messages were involved.

### Migration and usage

| Existing consumer | Shared owner and behavior |
| --- | --- |
| Home wine, ink, gold, paper, cream and line aliases | Resolve to primary, foreground, warning, card, secondary and border in that order. Home edge and width resolve to gutter and shop width. Keep existing component names during migration. |
| Tailwind surfaces, text, inputs, radii and focus | `index.css` supplies the semantic variables and inline theme. Use an input edge for controls and a decorative border for dividers. Reserve chromatic artwork for the mark and the actual samples. |
| Storefront, checkout, staff navigation and Save | `useShellInsets` measures live header, action and dock heights. Checkout replaces the dock. The desktop chat link floats only with sufficient room and no field focus. The browser owns the modal top layer. |
| Action ownership | Use `Button pending` for externally owned operations or `onAction` for a promise with caller-owned error handling. Proof actions share a synchronous lock. A 409 refreshes versions, clears confirmation and preserves revision text. Never automatically repeat a write after a lost response. |
| Feedback | Use `Notice` for one persistent status or alert and `ResultPanel` for a result with a next action. A catalog skeleton reserves its photo boxes. Keep links, retry and decisions reachable inside the current dialog. No timed toast or extra focus owner. |
| Dialog and drawer | Mount the native dialog with `useDialog`. Keep non-dismissable work within its owner and make destructive confirmation explicit. Lock derives from `:modal`. Removing a parent first transfers the opener to its child. |
| Motion | Transform or opacity for short state transitions. Use the existing reduced-motion helper for instant rail movement. The controls remain functional with animation events absent. Loading indicators reveal once over 200 ms. Reduced motion disables animations and transitions, including positional hover and press effects. |

### Language and content

Use the existing translation functions for customer-facing controls including clear search, reconnect, language direction, gallery position and Skip to content. Hindi and Urdu use script-aware leading. Product and category names follow the catalog fallback chain. The mark carries its own language. Keep phone numbers, INR amounts, order identifiers and quantities in isolated runs. Mirror directional controls while keeping product photos unchanged. Admin chrome and sign-in are English, with explicit language and direction on localized question fields. No locale path or alternate language URL was invented.

The language picker no longer fetches both Indic fonts on an ordinary English visit. The licensed Noto Sans Devanagari and Noto Nastaliq Urdu subsets are 116,888 and 233,536 bytes. At 390 px Chrome reported the selected Noto face for Hindi and Urdu when available. Blocking fonts kept the measured heading box heights at approximately 96, 109 and 144 px for en, hi and ur respectively. A second run restricted Chrome to DejaVu system fonts. Without web fonts, the English headline originally doubled in height. The local DejaVu Serif fallback at 80% restored the two-line 96 px title. On the final build both enabled and blocked runs measured 96.375, 108.781 and 144 px for the three heading boxes. The two local Noto files rendered their respective scripts when available. If both the relevant system and web fonts are missing, correct script rendering cannot be guaranteed. The returning Urdu visit still had a layout shift of about 0.089 during English-to-Urdu hydration. This is a single trace event, separate from the English lab medians. The no-shift gate remains open.

**Publishing dependencies**

1. For Premium cards, verify a genuine studio-owned cover and usage permission. Record the source and owner. Keep the existing fallback until approval. Check the invitation border and lettering in the 3:2 cover and narrow and wide crops before using Admin.
2. Keep “Poster 1” on hold until the studio confirms that the artwork and title identify the same piece. Check any missing product artwork at 4:3 and square sizes. Use the actual sample or the named unavailable state.
3. No records, product photos, names, claims about the founder or gallery identities were changed. Publishing and content approval remain separate.

### Fixture coverage and prior obligations

The [Iteration 1 change](../full-site-audit-fixes/tasks.md) owns the underlying contracts. The following checks exercise their existing UI paths.

| Area | Routes and interactions | Retained coverage |
| --- | --- | --- |
| Storefront and account | Home, focused rail, catalog, search, empty results, sizes, detail, Google handoff, four order steps, history, proof, tracking and profile | C01–08 routes, canonical filters, drafts, contact, quantities, estimates and proof identity. A synthetic lost order response produced one submission and a lookup with the same reference. |
| Operations | Dashboard queues, reconnect, order list/export, job sheet, legacy list, enquiry and contact history, artwork, proof, collection, delivery, dispatch, quality, refund and cancellation sheets | W01, W02, W12 legacy access, readable submitted answers, proof names, validation and keyboard access. |
| Settings | Shop, team, announcements, banner, delivery, processing, policies, coupon limits, campaign preview/cancel and mail recovery | W03, W07, W09, W10 versioned save, refresh, coupon constraints and confirmation. Closing a section with invalid limits leaves a way to return directly to the field. |
| Catalog and print | Product and category lists, create/edit, bad image replacements, visibility, category defaults, sizes, photos, questions, pricing tiers, options, templates, stock and history | W04–07, W10–11 form version, clear values, template versions, refresh, availability confirmations and stock keys. Two editors resolved a synthetic 409. Tier and question insertion/removal returned focus, retaining Hindi and Urdu edits. |
| Customers | Search, profile, address and order history, empty, single and fifteen-row lists, long strings, missing values and lakh balances | W08 pagination and filtering stay with the existing data layer. Reflow keeps semantic headings, captions and mobile labels. |

### Reproduction

Use Node 22 and Chrome in an isolated copy without environment files. Set the local API path to `/api`, disable any external chat number, set `CHROME_PATH` to Chrome and point `AXE_PATH` at the local axe-core 4.14.0 browser bundle. From that client run `npm test`, `npm run lint`, `npm run build`, then `node tests/builtRoutes.mjs`, `node tests/designTokens.mjs`, `node tests/primitives.mjs`, `node tests/storefront.mjs` and `node tests/staff.mjs`. Repeat each of the last two with `--matrix` and separately with `--edges`. Use a disposable `UI_CAPTURES` directory only when screenshots are needed.

- All 61 client tests passed. Lint, the client and SSR build, token checks, component tests and built-route checks passed. The delivery suite covers 23 named paths plus aliases and missing pages, initial and hydrated metadata, private navigation and Back. No private markup is included in the public graph.
- `npx --no-install tsc --noEmit -p tsconfig.app.json` and the corresponding node project each exited 0. `npx --no-install tsc --noEmit` exited 2 with baseline TS5101 for `baseUrl`. Keep the root configuration fix separate from the approved UI scope.
- The main Chrome matrix checked 135 shop and sign-in states and 108 staff states at 390×844, 768×1024 and 1440×900. All had one main, one h1, no page overflow and no reported Axe violations. Customer routes covered en, hi and ur RTL. Staff used English with mixed-script records. Additional checks included 24 home and legacy-proof scans, 13 staff edge states and 7 customer edge states. The counts include repeated views at different widths.
- Ten staff sheet scans returned incomplete contrast checks for the order summary or refund instruction. These paragraphs inherit ink `#29231F` on the opaque white sheet, 15.50:1. The backdrop sits behind the sheet. The final storefront matrix had no incomplete items. Automated coverage does not establish assistive-technology behavior.
- The edge suites exercised throttled 3G catalog reads, reversed response order, timeout, offline/reconnect, 500/retry, storage denial and corruption, duplicate proof activation, stale approval, expired sign-in, delivery, attachment, interrupted checkout, invalid replacements and discarded edits. Chrome also tested 320 px, short landscape, 24 px simulated insets, forced colors, reduced motion and 200% text on the shared controls. Taste and viewport checks included 320, 390, 768, 1024 and 1440 px and breakpoint neighbors.
- Scoped rollback was rehearsed on a disposable tree. Reverse the client patch together with its companion tests, remove only the new modules and licensed assets from this change, then compare with the original tree. The rehearsal matched the baseline byte for byte. No branch reset, commit or deployment was performed.

### Performance and remaining release gates

| Gzip, decimal kB | Baseline | Final build | Difference |
| --- | ---: | ---: | ---: |
| Entry JavaScript | 151.71 | 155.71 | +4.00 |
| Entry CSS | 23.73 | 24.05 | +0.32 |
| Lazy AdminCatalog | 16.36 | 17.20 | +0.84 |

The public entry now includes shared head handling, gallery navigation, status views and layout measurement. An intermediate build near 169 kB brought more primitive code into the public entry. Keeping catalog controls native reduced that cost. The staff catalog chunk stayed off the home network trace. No runtime package, package lock or new kit was added.

Lighthouse 13.9.1 used a cold, local English home fixture. These six runs preceded the final reduced-motion and DejaVu fallback CSS adjustments. Results are lab observations. Network byte counts include local response overhead.

| Profile | Three LCP runs in ms | Median LCP | Median CLS | Median TBT |
| --- | --- | ---: | ---: | ---: |
| Mobile | 2109, 2183, 2330 | 2.18 s | 0.00298 | 9 ms |
| Desktop | 723, 724, 729 | 0.72 s | 0.00040 | 0 ms |

The browser requested one responsive invitation hero per run, about 45 kB mobile and 143 kB desktop. The four Latin requests transferred about 124 kB total. No Noto requests appeared in the English trace. The existing 475 kB invitation fallback and 68 kB stationery image also appeared within the browser's loading distance. Review a smaller authentic derivative with the studio before replacing media. Treat the entry, font and image figures as comparison budgets for the next change.

**Release remains open.** The remaining checks in [tasks.md](tasks.md) include zero font and image shifts, full 200% browser zoom and target geometry across all routes, narrow and wide real artwork review, hardware and assistive technology, and the independent root TypeScript fix. The automated matrix ran during implementation. Targeted builds, font, interaction and route checks followed the last adjustments. Physical iOS and Android keyboards, real screen-reader output, deployed caching and indexing, and field p75 LCP, CLS and INP are **Not reviewed**. No field measurements were supplied. Lab TBT cannot establish INP. Keep the change unarchived until the release gates are met.
