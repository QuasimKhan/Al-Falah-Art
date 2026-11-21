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

Before production rollout, record the current `.last-good-tag`, verify the Atlas snapshot, and run the same tests against staging. The GitHub workflow health-check rollback handles a failed API release; to manually restore, set `IMAGE_TAG` to the saved tag and run `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-deps api web`. For data recovery, follow [legacy migration recovery](LEGACY_MIGRATION.md) and restore to a separate Atlas database before changing production traffic.
