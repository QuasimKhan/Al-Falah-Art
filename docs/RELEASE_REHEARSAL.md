# Staging rollout rehearsal

Run this only against a staging Atlas database and staging domain. It captures a database dump, runs the migration in read-only mode, checks API and SSR health, and leaves the prior image tag available. It does not change the active production release.

```bash
export MONGO_URI='mongodb+srv://...staging...'
export STAGING_URL='https://staging.example.com'
export BACKUP_DIR="$PWD/../protected-backups/al-falah-staging-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
mongodump --uri="$MONGO_URI" --out="$BACKUP_DIR"
test -n "$(find "$BACKUP_DIR" -type f -size +0c -print -quit)"
(cd server && npm ci && npm run build && MONGO_URI="$MONGO_URI" npm run migrate:legacy)
curl --fail --show-error "$STAGING_URL/api/v1/health"
curl --fail --show-error "$STAGING_URL/" | rg -q 'Al-Falah Art'
```

Then run the staging journey in `E2E_SCENARIOS.md`: public product browsing, customer Google sign-in, Unicode/RTL submission, test-mode advance payment, proof revision, approval, balance settlement, pickup, and courier delivery. Verify each order's state history and payment total in the database and verify the original tracking token still resolves.

Before production rollout, record the current `.last-good-tag`, verify the Atlas snapshot, and run the same tests against staging. The GitHub workflow health-check rollback checks API readiness, catalog rendering, styles and JavaScript. To manually restore, set `IMAGE_TAG` to the saved tag and run `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-deps api web`. For data recovery, follow [legacy migration recovery](LEGACY_MIGRATION.md) and restore to a separate Atlas database before changing production traffic.

## Order release checks

1. Run the [local verification commands](../README.md#verification). The restore rehearsal dumps generated test data, restores it to a separate database and compares collection counts and a completed order. It uses no production records.
2. Before a real release, restore a staging snapshot to a separate staging database and verify sample proofs, historical orders and payment totals. Check that the new notification worker can insert jobs and that the configured test inbox receives a single message per milestone.
3. Apply the updated Nginx upload limit on the host and validate the configuration. Confirm the shipping environment has the shared build context and a replica set. Run the [provider scenarios](E2E_SCENARIOS.md) with test accounts.
4. Run `scripts/check-web.sh https://your-staging-domain` and check the API health endpoint. Check signed proof and template access separately. Existing public legacy URLs remain in older enquiries and require a separate media migration if they must be revoked.
5. Before rolling back application images, pause writes and review any orders in new cancellation, refund or artwork correction states, outstanding captures and unsent notifications. Preserve those records when restoring service.

## Print shop workflow verification, 19 December 2026

The local rehearsal used generated records on a loopback MongoDB replica set, production client and server builds, Chromium, signed test sessions and simulated Razorpay, Cloudinary and Brevo responses. It sent no real mail or WhatsApp messages and collected no money.

| Capability | Local evidence |
| --- | --- |
| Catalog | Generated slugs, photo order, a stamp with its own wording, a poster with one authoritative size and an unavailable template-only item |
| Checkout | Both Purple Card paths, an uploaded PDF, a multilingual wedding brief, custom banner dimensions across sign-in, stale price rejection, delivery changes and pickup |
| Coupons | Admin creation of a capped percentage code, one-use exhaustion and release after a rename, rejection of an invalid code, applying and removing discounts at setup and review |
| Storefront | Redirect from the retired Offers page, server rendering of all five shop information pages and admin changes to team and refund copy |
| Print setup | Product search, direct setup link, a saved 120 GSM size with a ₹10.50 price, inherited production time and excess stock rejection |
| Print output | A4 receipt and matching production job sheet, balance after counter and online payments, sign-off area and pagination with a long sample brief |
| Payments | Concurrent verification and webhooks, failed and delayed captures, expiry, refunds, counter receipts, two browser sessions, reconnection and unrelated-session isolation |
| Files | Mobile previews for JPEG, PNG, WebP and PDF, rejection of corrupted content, revoked local links and a missing file followed by a refreshed link |
| Records | Saved letterhead, token renewal, denial of anonymous exports, PDF download, filtered CSV, order restoration and repeatable repair on a restored copy |
| Operations | Phone search across two pages, payment filters, stale edits, contact links and WhatsApp drafts in three languages |
| Communications | Fake mailbox and campaign API, duplicate confirmations, consent withdrawal, suppression, retry limits and ambiguous responses |

### Before enabling live traffic

- [ ] Build and smoke-test both production images in CI. Validate Nginx on the host. Preserve token-free access logs, unbuffered event delivery, the 20-second heartbeat and the 102 MB request limit.
- [ ] Back up and restore a staging snapshot. Follow the [settlement checks](ADMIN_OPERATIONS.md#reconcile-receipts) for orders and enquiries before using payment filters on historical records. Resolve ambiguous receipts and index conflicts against the provider. Keep the original dump.
- [ ] Verify Google sign-in, authenticated Cloudinary download links, a real shop logo on the receipt, and a Razorpay test capture with the staging webhook. Test the shop's delivery settings, contact details and promised dates.
- [ ] Review the public contact and grievance details, delivery promises, privacy notice, return costs, cancellation and refund terms with the shop owner and adviser.
- [ ] Verify the Brevo sender and admin inbox. For promotional campaigns, check contact blocklist permissions and the dedicated campaign folder. Use consenting test recipients only. Check provider history before retrying any uncertain delivery.
- [ ] Confirm rollback image tags and reconcile in-flight transactions and queued messages before any rollback.
