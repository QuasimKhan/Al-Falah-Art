## Why
Direct storefront links and crawler endpoints failed on Vercel during the follow-up to full-site-audit-fixes and ui-design-system-overhaul. The same review found interrupted submissions, ambiguous proof instructions and stale Admin edits.

## What Changes
- Package and smoke-test the Vercel renderer with the Render API configuration. Retain explicit Docker support.
- Bound pending work, isolate requests by record, recover interrupted actions, validate proof decisions and make recovery queues accessible.

## Capabilities
### New Capabilities
- `split-host-rendering` covers public and private entry points.
- `order-action-recovery` covers order, proof, staff and worker recovery.

## Impact
Client, API validation, recovery workers, mail list and CI. Preserve settlement, stock math, auth, schemas and prior UI work. No live writes or deployment.
