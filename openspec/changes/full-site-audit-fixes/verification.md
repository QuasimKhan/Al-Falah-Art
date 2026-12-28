# Verification record

The automated checks use synthetic fixtures. The [connected catalog review](#connected-catalog-review--28-december-2026) records the separately approved edits and public browser checks. Provider and deployment limitations are listed under [outstanding evidence](#outstanding-evidence).

## Storefront and admin review

Run `CHROME_PATH=/usr/bin/google-chrome node tests/storefront.mjs` in client. The browser script starts Vite on loopback and intercepts API and external requests. The optional `VIRTUAL_READER` variable points to the installed Guidepup virtual screen reader ESM entry. The local check used version 0.35.0 in a temporary QA directory, bundled for Chrome. This checks announced text in a simulated reader. Hardware and native assistive technology remain release tests.

| Finding | Fixture and result |
| --- | --- |
| H01, H02, H14, H17 | CardPhotoSlider on a 320 px screen with 12 images, 24 × 24 CSS px buttons and 8 px markers in a dark pill. The focused rail takes arrow keys. Track position, current marker, manual scroll, RTL, reduced motion and resize checks passed. Tab leaves the control. |
| H03–H05, H08–H09 | Offline content examples and browser checks cover Election posters, Premium cards, Potli bags, Embroidered Bridal Potli Bags and Samajwadi Party Campaign Poster. The example campaign name remains a fixture. See 5.2–5.3 for the actual publication decisions. |
| H06, H07, H15 | “Pick up or receive delivery” and “Track or reorder” appear in the process section. Guest, empty history and reorder of 125 copies passed. Text and focus use cream #fff3dc against #4a1e29 at 12.66 to 1. |
| H10 | Verified founder, unverified single person, team, contact and missing portrait fixtures. Only an explicitly verified founder qualifies for “Meet the founder”. See 5.4 for the confirmed roster and language checks. |
| H11, H12 | At 320 px the fixed chat link originally intersected search. The in-flow link cleared search at 320, 375, 768 and 1280 px. The cover, product fallback and illustration fixtures passed. See 5.5 for the approved cover correction. |
| H13 | One to four products with long and short translated names, missing prices and different rate types. Two-line titles and price alignment passed in English, Hindi and Urdu. |
| H16 | Footer phone and email links have resting underlines. Missing and formatted contacts and link targets were checked. |
| H18 | Reloaded server-rendered privacy markup with a stored language and opened catalog directly. No hydration errors. Blank Urdu used the English override, missing English used the base, and English policy paragraphs retained their language. |
| H19, N08 | Hindi and Urdu at 375 × 700 with simulated guest and authenticated sessions. Checked missing quantity, fresh estimate, blank brief, review, pickup order payload, failed payment, proof approval, tracking and reorder. Decoded customer and staff links preserve references with and without a URL in three languages. Native speaker and live provider review remain open. |
| H20, H21 | At 568 × 320 and the 284 × 160 CSS viewport equivalent of 200% zoom, Tab reached each menu action. Escape returned focus to menu or bell. Opening one closed the other. Caption and alert text #65574d on #fbf8f2 measured 6.55 to 1. Link default and focus #4d443c on #fbf8f2 measured 8.97, current #7c2638 on #f3e9dc 7.99, hover #29231f on #f7f2e9 13.90 and pressed #29231f on #f3e9dc 12.92. |
| W12 | At 768 × 720, Tab entered the long submission, Page Down scrolled it and Tab moved to the proof picker and notes. One-line text added no tab stop. Guidepup read the named region, both labels and the rejected-file error. |
| O08 | A mocked controller rejected invalid input before any profile lookup. 180 UTF-16 units round-tripped in three scripts. The browser retained 181 characters and reported street, phone and PIN errors with zero saves. Correction submitted once. |
| W10, F03 | Last-template and coupon warnings, cancel, two clicks with one versioned PUT, rejection and draft retention passed. Equal template titles were distinguished by code and version. A failed image, retry and replacement URL preserved selection identity. |

## Local operations and release evidence

- **4.1** — With the connection predicate false, GET /api/health returned 200 and /api/v1/health returned 503 with no-store. Restoring the predicate returned 200. The scheduled probe fixture refused a missing host, a host with a path, a disconnected response and liveness-only JSON. It checked the failure annotation. Operator receipt and the active origin need 5.7–5.8.

- **4.2** — The isolated worker suite exercised EMPTY, RETRY, SKIPPED and FAILED, including an overlapping slow run. The reported age measures the oldest observed item in a pass, not an unbounded scan of the queue. Repeated service warnings are suppressed for a minute. No provider message or identity entered the captured records.

- **4.3** — Search found no imports of client/src/App.css. After removal the browser and SSR builds passed. server/src/routes/authRoutes.ts now calls AppError in requireGoogleOAuth for a host or scheme mismatch, so its import remains necessary.

- **4.4** — The Multer fixture accepted 10 MiB and 20 MiB at their respective limits, rejected one byte over with 413 and excess file counts with 400. A local Nginx 1.28.3 process used the parsed 102M and 20M directives and a loopback body sink. Under 102M, 20,971,643 bytes, 31,457,513 bytes and 104,858,163 bytes passed. Five 20 MiB files plus sixteen 128 KiB fields and framing totaled 106,956,275 bytes and returned 413. Bootstrap accepted 10,485,883 and rejected 20,971,643. These are body-size probes, not provider or file-content approvals.

- **5.6** — server/tools/contentPreview.test.mjs tested original → reviewed edits → zero further edits → rollback with fresh versions → renewed preview. The inverse skipped an intervening cover edit and a stale version, preserved unrelated Hindi text and proposed no second rollback. Only disposable data was used. A live publication record must remain private.

- **6.1** — In a separate workspace without .env files, using Node 22.22.1, server `tsc --noEmit`, client `tsc -p tsconfig.app.json --noEmit --incremental false`, `tsc -p tsconfig.node.json --noEmit --incremental false` and `npm run lint -- --no-cache` all exited zero.

- **6.2** — Both `npm run build` commands passed using `VITE_API_URL=/api`. The compiled Express application imported without starting the server. The client browser and SSR outputs passed the built route walk. All 222 automated cases passed, with zero skips or failures in the selected suites. The browser programs are additional checks.

| Suite | Invocation in isolated workspace | Passed |
| --- | --- | ---: |
| Client | `npm test` in client | 58 |
| Server | `node --import tsx --test --test-concurrency=2 src/{auth,config,controllers,middlewares,models,services}/*.test.ts` in server using a test-only environment, empty dotenv file, loopback placeholder URI and synthetic signing material | 159 |
| Offline | `node --test scripts/probe.test.mjs server/tools/contentPreview.test.mjs` at root | 5 |

Excluded the migration suite, database-backed journeys, seeds, data repair, live provider tests, deployment and production mutations. The server invocation selected non-migration suites by directory. Generated build and QA files were kept outside the checkout.

- **6.3** — client/tests/builtRoutes.mjs walked the 23 audited paths plus sample and category aliases in the production renderer and Chrome. It exercised noindex, guest shells, missing/old slugs, history with Unicode category and product slugs, search and sort, asset MIME and hydration. client/tests/storefront.mjs opened an alert into the correct account order. The client checkout, session, orderDraft and WhatsApp suites exercised dismissal, retained choices, translated messages and encoded references. The server financialViews mail sink checked both mail formats and the HTML receipt MIME response. No customer messages were sent.

- **6.4** — server/src/middlewares/apiInputs.test.ts exercised all 99 current registrations. The original 95 gained a campaign decision, legacy proof revision, submission recovery and counter receipt recovery. With terminal controller sentinels and synthetic identities, 662 checks matched expectations. Public or correctly authorized access reached the sentinel (204). Guest and disabled identities at protected boundaries got 401. Customer, other customer and revoked staff at staff boundaries got 403. Missing CSRF on a protected mutation got 403. Each denial left the sentinel count unchanged. These are middleware statuses. A 204 on a public token route means token validation is delegated to its controller. Separate orderViews tests exercised cross-owner denial (404, zero signatures) and owner/staff signed URLs (300-second expiry). Companion suites checked private cache policy, unsupported fields, malformed params, redaction and 429 with Retry-After. No database or provider was contacted.

- **6.6** — 39 cases passed in submission, variants, orderPricing, stockReservations and paymentRecovery. In the submission controller fixture, two units with a 100 paise coupon gave 19,900 for pickup, 40,300 for area with flat courier and 20,400 for sheet with weight courier. Both courier selections inherited a same-size rate. After a simulated lost response the retry reused the order. Account list, detail, public tracking and the snapshot agreed on the total. Advance and remaining installment were each half. The unpaid balance was the full price. Final tracked units were reserved once and the untracked case had no hold. The expiry and coupon fixtures exercised the inclusive start, exclusive end, simultaneous last redemption, release and reuse. The browser covered localized review and pickup separately. All persistence and provider calls were doubled.

- **6.7** — All 20 deterministic cases in server/src/controllers/paymentRecovery.test.ts and server/src/services/refunds.test.ts passed. Both parent types received a 50,000 paise advance under competing client, worker and signed webhook paths including duplicate and out-of-order failures. Modern pickup then accepted a single 20,000 counter payment on two submissions. Reconciliation covered the missing balance callback (30,000 modern, 50,000 legacy), delayed replay and zero due on 100,000. Separate cancellation and refund fixtures exercised late captures, expiry, review blocks, signed replay and cumulative 20,000 then 80,000 reversals. These use in-memory transaction and provider doubles. Real database isolation and gateway registration require staging.

- **6.8** — 19 cases passed across fulfillment, submission, orderTransitions, orderViews and assetLifecycle. The modern controller rehearsal used authenticated upload doubles, rejected a bad correction before upload, retained the original and required the owner’s decision on version two. The stale decision and second approval returned 409. Both pickup and courier histories matched every actor, consumed stock once and required two receipts before handoff. Customer detail omitted storage keys and actor IDs. Legacy tests preserved the original and blocked stale approval. The isolated URL signer checked the 300-second limit. The cleanup fixture exercised leases, linked files and retry after failed destruction. An actual provider expiry and listing still depend on 5.9.

- **6.9** — Run `CHROME_PATH=/usr/bin/google-chrome node tests/staff.mjs` from client. Two isolated contexts shared a simulated API. Two edits based on version 4 produced a 409 comparison and an explicit reapply against version 5. Both fields survived. Adding one field advanced the form revision once. The two sessions covered the five catalog tabs, customer search and detail, eight queues, legacy renewal, settings clear, redemption floor, campaign cancel and confirmation, plus 500 and 501 row previews. A short outage originally left the dashboard at zero after reconnect. With the online listener it refreshed to three without reload. The refresh suite checked every dependent key and preserved separate user and submission state. Companion staff cases in storefront, adminCatalogController, financialViews and outbox cover templates, alerts, inventory, actual export selection and server-side version rejection. No campaign, renewal or export hit a real service.

- **6.10** — In server/src/services/outbox.test.ts, two in-process schedulers ran the seven production passes against shared storage doubles. Independent stop signals interrupted the first reads. Both drained and restarted with a failing recipient. Six attempts produced one incident, 50 other email jobs and 51 unique notifications. An explicit retry recovered the last email and removed the incident. The delivery and workerControl suites covered failed providers, suppression, unknown outcomes, staff evidence, stale leases, shutdown deadline and bounded backoff. client/src/lib/refresh.test.js checked poll fallback and reconnection. These are deterministic interruptions. No process was killed against a real database.

- **6.11** — Set AXE_PATH to axe-core 4.14.0 axe.min.js and VIRTUAL_READER as above. Chrome reported zero matching violations and zero horizontal overflow in 24 scans (WCAG 2.0, 2.1 and 2.2 A/AA tags) on the fixture home in en/hi/ur and staff proof screen in its English UI. Viewports were 320×700, 375×700, 768×900 (staff 768×720), 1280×900, 568×320 and the 284×160 CSS reflow equivalent of 200% zoom. All 18 home combinations exercised keyboard direction, focus, labelled targets and reduced motion with a 24 px bottom safe area. The initial visible WhatsApp wording and accessible name disagreed across the home matrix. The link now uses the visible translation. A staff navigation contrast failure at 568×320 en cleared after setting an explicit background and waiting for layout. The repeat scan asserts violations and overflow. See H01–H21 and W12 above. Virtual speech and viewport simulation do not establish native device or screen reader support.

## Finding coverage for 6.12

The audit baseline is `1b6433b63bb6caed0a6a6fa30eaab4fbc125638e`. Original evidence line numbers describe that revision. Test names below are file stems in the suites above. Each finding has a matching design heading, requirement and task link. These checks cover 12 P0, 44 P1, 26 P2 and 4 P3 IDs. One finding can require multiple implementation or release tasks.

| Findings | Primary local evidence | Release dependency |
| --- | --- | --- |
| A01–A06 | requestDiagnostics, authService, oauthAttempts, handshake, environment, session, authMiddleware, capacity, apiInputs | 5.7–5.8, 6.5 |
| C01–C08 | catalogEdit, questionLabels, pricingSlabs, catalogAdminContract, catalogReadContract, adminCatalogController, variants, catalogPresentation, builtRoutes | 5.2–5.5, 5.8 |
| F01–F03 | artwork, printArtworkValidation, orderArtworkPolicy, assetLifecycle, fulfillment, storefront | 5.9 |
| H01–H21 | Home and account matrix above, productRendering, DirectionalInput, contentPreview, storefront | 5.2–5.5, native device review |
| I01–I07 | origins, environment, workerControl, probe, requestDiagnostics, ssrDocument, builtRoutes, local Nginx checks | 5.7–5.9 |
| M01–M09 | orderPricing, paymentRecovery, finance, financialViews, refunds, checkout, submission | 5.9, replica-set rehearsal |
| N01–N08 | orderContact, financialViews, outbox, delivery, whatsapp, staff, storefront | 5.7–5.9 |
| O01–O08 | idempotency, submissionReference, submission, orderDraft, FormSchemaRenderer, orderViews, stockReservations, paymentRecovery, fulfillment | Replica-set and provider rehearsal |
| R01–R04 | financialViews, orderViews, fulfillment, staff | Public URLs and receipt access in staging |
| W01–W12 | adminCatalogController, adminPages, catalogEdit, refresh, stockReservations, submission, staff, storefront | Staff review with staging roles |

## Connected catalog review · 28 December 2026

The studio approved exactly five business field changes on the connected database. The three category labels and the bridal product use their base name without an English override or SEO title. The versioned admin reads and public catalog reads agreed. The offline utility proposed five changes on four IDs, with no ambiguous matches. A single transaction compared the ID, version, full previous name, image and slug before writing. All four documents advanced one version. Only the approved fields and normal revision metadata changed.

| Task | Result | Verification |
| --- | --- | --- |
| 5.2 | **Complete.** Election Poster → Election posters, Potli → Potli bags and Premium Card → Premium cards | Form revisions remained 2, 1 and 2 respectively. Slugs, translations, sibling data and both historic order snapshots matched the pre-edit checks. |
| 5.3 | **H08 complete.** The full reviewed bridal bag listing now reads “Embroidered Bridal Potli Bags”. | Product identity, artwork and slug were unchanged. Both poster listings were preserved. See the H09 decision below. |
| 5.5 | **Complete.** Removed the incorrect category image reference. | The previous image was a news graphic. No matching Premium Card product provided a cover. The Wedding Card fallback now renders `invitation-portrait-768.webp`. Verified both crops at 375 and 1280 CSS px on the dev client and the public Vercel storefront. No CDN upload, deletion or media replacement occurred. |

Fresh admin and storefront reads returned the four approved names. The repeat preview reported four already-correct records and zero further changes. The inverse preview contained five fields. The owner-only local record `catalog-review.json.secret` beside this file contains the exact before-values, reviewed IDs, versions, public media and comparison digests. It is excluded from Git and has mode 0600. Keep it private. Before a reversal, compare each current value and version with the approved result. Skip conflicts and preserve unrelated later edits. A reversal was rehearsed only on disposable data.

### Studio identity · 5.4

The studio explicitly confirmed that the named owner is the sole founder and that the existing portrait is of that person. There are no separate named manager or editor entries. An unnamed portrait had counted as a second person. The shared Home and About introduction now counts named roles independently of image loading. The staff editor explains how to use the portrait field. The connected owner verification flag remains off because a settings write falls outside the five authorized changes.

| Language | Connected data in the updated local client | Browser-only preview with the verified founder flag |
| --- | --- | --- |
| English | Meet the owner | Meet the founder |
| Hindi | मालिक से मिलें | संस्थापक से मिलें |
| Urdu, RTL | مالک سے ملیں | بانی سے ملیں |

All twelve Home and About combinations passed. The saved portrait loaded with the owner’s name and no manager caption. The separate staff, anonymous portrait, contact-only and broken-photo cases passed in `client/tests/storefront.mjs`. The deployed client still displayed “Meet the team” at review time. The preview did not publish a founder designation.

## Outstanding evidence

| Task | Status and what would close it |
| --- | --- |
| 5.3 | **H09 held.** “Poster 1” and its gallery contain news graphics about talks between parties. They do not establish that this is a Samajwadi Party campaign design. Keep both poster names unchanged pending representative artwork and approved copy. |
| 5.4 | **Publication pending.** After the updated client and API are deployed, the separate settings change is under Shop settings → Shop details & About us → About us & team → “I’ve verified that the named owner founded the studio”. Verify the published Home and About headings after a fresh read. |
| 5.7 | **Origins observed, operator checks pending.** The local web origin is `http://localhost:5173`, the client API base is `http://localhost:5000/api` and the configured callback is `http://localhost:5000/api/v1/auth/google/callback`. The public client at `https://alfalahart.vercel.app` fetched the catalog from `https://al-falah-art.onrender.com`. Both APIs returned database readiness. Credentialed preflights allowed the matching web origin and CSRF header. Google console registration, hosted secrets, proxy settings, third-party cookie behavior and authenticated round trips remain unverified. |
| 5.8 | **Partial.** Render liveness and readiness returned JSON 200 with private no-store. Vercel returned HTML 200 on /api/v1/health. The observed client uses the separate Render API. The deployed HTML for home, About and filtered catalog contained the client shell. No SSR rollout is established. GitHub reported no repository-level Actions variables, environments or deployment entries. The prior scheduled job used Render liveness. Confirm the intended public API with the operator and configure ACTIVE_API_ORIGIN before rolling out the new probe. Verify staging SSR, cache, body limits, shutdown grace and rollback separately. |
| 5.9 | **Razorpay blocked.** The development profile contains a live-mode key. No payment was attempted. A test-mode profile and registered webhook trace are required. **Cloudinary partial.** Public catalog images loaded. Authenticated access, expiry and orphan cleanup still need a test account. **Mail blocked.** A Brevo key is configured and no isolated sink was established. Do not rehearse sends or suppression here. Development shares the public catalog and starts scheduled workers in server/src/server.ts. Use separate test storage and providers for transactional rehearsals. |
| 6.5 | **Guest and synthetic checks passed.** Anonymous /api/v1/auth/me returned 401 with valid CORS locally (request ID `9b8c8c94-4870-4326-8058-0102ba4128af`) and on Render (`fabea9af-6e94-46dc-b63e-04fcf51cd3cb`). Neither request was a Google callback. handshake.test.ts exercised simulated provider returns, missing nonce, replay, declined consent, protected writes and logout. apiInputs covered unconfigured 503. A real Google account, authenticated HTTPS round trip, denied cookie and protected-write rehearsal are outstanding. |
| 6.12 | **Release review pending.** Strict validation, cross-reference checks and local reversal rehearsal passed. The tracked and untracked diff still requires review. Preserve financial, delivery, consent and audit evidence during a deployment rollback. No release or archive was performed. |
