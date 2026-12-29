# Reliability verification

29 December 2026 · `feat/ui-design-system-v2`

## Local evidence

| Findings | Coverage | Result |
| --- | --- | --- |
| 01–03, 19 | `npm run build:vercel` using separate test origins. Invoke the emitted Node function from a clean temporary directory with a simulated API. Verify SSR, canonical crawler URLs, direct product, private routes, missing product, catalog outage and a separate deadline test. | Passed locally. The hosted function still needs a deployment and log review. |
| 04, 13, 15–18 | Offline mutation, stale snapshot after a settings save, no repeat background reads after terminal errors, retry after HTTP 500 and missing tracking links. | Passed in Node and Chrome. The Admin recovery test verifies zero writes after reconnect. |
| 05–07, 20 | Silent checkout, double activation, late callback, failed script, conflicting and oversized proof comments, navigating by notification and stale proof conflicts. | Passed with fixture providers. No live payments or real Google accounts used. |
| 08, 14 | Isolated replica set with two stale holds in single-item batches, 51 failed email jobs and invalid query parameters. | Passed. Holds remained reserved for review and the completed order was unchanged. |
| 09–12 | Cancel or confirm stock target changes, switch template product, discard questions, clear native file controls, navigate mail pages. | Passed in mobile Chrome with fixture data. |

Both client build profiles, the backend build, TypeScript, lint, 66 client tests and 163 backend tests passed. Chrome covered 23 named built routes, missing paths, redirects and history. The storefront and staff suites recorded 287 automated accessibility scans with no reported violations. Axe marked contrast cases incomplete in 11 scans. These require visual review. The public matrix covers English, Hindi and RTL Urdu at 390, 768 and 1440 px. Staff screens use their existing English copy.

The end-to-end test uses only a temporary loopback MongoDB replica set, simulated gateways, a simulated sign-in return and synthetic product artwork. Test fixtures now exercise both order and reservation deadlines, enforce strict recent-product IDs, dispatch web routes before the terminal API 404, and check localized messages and current form labels.

## Hosting boundary

At 13:21 IST the existing Vercel homepage and Render health endpoint returned 200. The existing Vercel catalog, robots and sitemap URLs still returned 500 with FUNCTION_INVOCATION_FAILED. No production deployment, data change or settings change was performed. The original exception cannot be confirmed without function logs. Docker daemon access was denied locally, so container builds remain a CI check.

The [deployment guide](../../../docs/DEPLOYMENT_GUIDE.md#public-routes-on-vercel) lists the split-host settings and rollback checks. Verify live URLs and the function logs after deployment. Confirm the Render instance stays awake for scheduled workers, Chromium is present, and real browser sign-in works with the configured domains.
