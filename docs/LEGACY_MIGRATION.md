# Legacy data migration and recovery

The legacy migration adds paise pricing/payment values, stable product slugs where they are unambiguous, and customer-to-Google-user links where the verified normalized email matches exactly. It does not delete or rename records. It does not update `Enquiry` documents or their tracking tokens; the existing enquiry and tracking API remains the compatibility path.

## Before applying changes

1. Put the application in a maintenance window so that product prices, customer accounts, and legacy payments are not changing during the migration.
2. Back up the database to a new, protected directory. Keep this backup outside the repository and restrict access because it contains customer data.

   ```bash
   mongodump --uri="$MONGO_URI" --out="./backups/al-falah-$(date +%Y%m%d-%H%M%S)"
   ```

3. Verify that the backup contains the expected collections and that its files are non-empty. For a recovery rehearsal, restore it to a separate staging database before touching production.
4. Run the migration in its default read-only mode. It only needs `MONGO_URI`; use `ENV_FILE` to load the protected root environment file:

   ```bash
   cd server
   npm ci
   npm run build
   ENV_FILE=../.env.prod npm run migrate:legacy
   ```

   The report lists planned collection updates by record ID and field, customers/products needing manual review, unresolved email matches, and whether each legacy enquiry has a tracking token. It never prints the token values or email addresses.
5. Review ambiguous and unresolved records. The script does not link customers by phone, choose between duplicate email records, or invent a replacement tracking token.

## Apply the additive migration

After reviewing the dry-run output and confirming the backup, apply it with both explicit flags:

```bash
cd server
ENV_FILE=../.env.prod npm run build
ENV_FILE=../.env.prod npm run migrate:legacy -- --apply --confirm
```

When running on the EC2 host, use the already-built API container instead of installing Node on the host:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api node dist/migrations/migrateLegacyData.js
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api node dist/migrations/migrateLegacyData.js --apply --confirm
```

The apply mode writes only these additive values:

- `Product.slug` and `pricingSlabs[].unitPricePaise`; the legacy rupee `pricePerUnit` remains intact.
- `Customer.userId` and normalized `Customer.email` for exact verified Google email matches.
- `Payment.amountPaise`, `purpose`, `currency`, and `provider`; legacy rupee `amount`, status, enquiry reference, and Razorpay identifiers remain intact.

The update plan is idempotent. Re-running it does not replace existing paise prices, customer links, or payment paise amounts. Enquiry documents and tracking tokens are read for the report and are never sent to a write operation.

## Recovery

These writes are additive. If the report or post-migration checks reveal a problem, stop new order/payment activity and keep the original dump. Re-run the script in dry-run mode to identify remaining planned fields. For a full database rollback, restore the dump to a separate recovery database first and verify it before directing the application to it:

```bash
mongorestore \
  --uri="$RECOVERY_MONGO_URI" \
  --nsFrom='al-falah-art.*' \
  --nsTo='al-falah-art-recovery.*' \
  --drop \
  "./backups/REPLACE_WITH_BACKUP_DIRECTORY/al-falah-art"
```

Replace the source database name and backup path with the values used for the dump. `RECOVERY_MONGO_URI` must point to an isolated recovery database; do not use the live application URI with `--drop`. After checking recovered customer links, prices, payments, and enquiry tracking in staging, either deploy the previous application release against that restored database or use the database team's documented restore procedure for a production rollback.

Keep the backup until the owner confirms catalog totals, customer links, and legacy tracking links. Unmatched customers and enquiries remain readable and can be reviewed later without blocking the new account-based order flow.
