# Al-Falah Art deployment and scaling

**Release gate** · Rehearse with an isolated database, test keys and approved staging accounts. Keep public sales closed until the hosting, payment, inventory and recovery checks below pass. No release command belongs in a migration or build hook.

## 1. Choose the hosts

**Commercial launch** · [Vercel Hobby is for personal, non-commercial use](https://vercel.com/pricing). Upgrade to Pro before commercial operation, rebuild with the production origins, verify SSR and OAuth, then cut over DNS. An alternative is a Node VPS running `client/server.mjs` behind TLS. Cloudflare Pages requires adapting the SSR function or keeping the Node renderer as an origin. Uploading the static directory alone loses direct-route status and metadata.

Use Node 22 on both hosts. In Vercel set the project root to `client`, include sibling `shared` and use `vercel.json` with no output directory override. The build creates a Node renderer and hashed assets. In Render keep the **repository root** as the build context, build with `npm ci --prefix server --include=dev && npm run build --prefix server`, start with `npm start --prefix server` and set health to `/api/v1/health`. Use an Atlas replica set with transactions and change streams. Keep the API behind the one trusted proxy expected by Express.

| Host | Names and values |
| --- | --- |
| Vercel build | `PUBLIC_URL=https://shop.example.com` and `VITE_API_URL=https://api.example.com/api`. Replace these examples with the real domains. `VERCEL_PROJECT_PRODUCTION_URL` is the fallback for `PUBLIC_URL`. Optional `VITE_SHOP_WHATSAPP` is the approved international-format number. Every Vite value is public. |
| Render identity | `NODE_ENV=production`, `CLIENT_URL=https://shop.example.com` and `PUBLIC_API_ORIGIN=https://api.example.com`. The platform supplies `PORT`, default 5000. Use bare origins without a path. |
| Render data and auth | `MONGO_URI` for the dedicated database, `JWT_SECRET`, `OAUTH_SESSION_SECRET` and an independent `CSRF_SECRET`, each secret at least 32 random characters. CSRF otherwise falls back to JWT. `ADMIN_EMAIL_ALLOWLIST` is a nonempty comma-separated list of verified staff email addresses. Check database overrides in the staff allowlist. |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL=https://api.example.com/api/v1/auth/google/callback`. Register that exact redirect and the shop origin with Google. |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Verify public catalog delivery and authenticated private downloads separately. |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Use provider-specific secret storage on Render. |
| Email | For Brevo set `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` and `BREVO_SENDER_NAME`. Verify the sender. `BREVO_FOLDER_ID` is optional. SMTP order mail uses `EMAIL_TRANSPORT=smtp` and `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` on a host supporting SMTP. Confirm delivery before opening. |
| Resource controls | `MONGO_POOL_SIZE=6` (5–10), `UPLOAD_CONCURRENCY=1`, `SHUTDOWN_GRACE_MS=25000`, `RATE_STORE=memory`, `CACHE_STORE=memory`, `JOB_RUNNER=inline`, `SERVER_PDF=off` on Render. Leave `BASE_QUOTE_COMPAT_UNTIL` unset. Leave `REQUESTS_PER_MINUTE` unset for the validated defaults in `server/src/config/environment.ts`. |
| GitHub Actions | `ACTIVE_API_ORIGIN` is the API HTTPS origin without a trailing slash. `API_KEEP_ALIVE=true` adds a second probe. The scheduled readiness probe runs even when this is unset. Disable the schedule if sleeping is intended. Leave `DEPLOY_PROFILE` unset for split hosting. |
| Node VPS alternative | Build the client with `VITE_API_URL=/api`, proxy `/api` to the API and set `PUBLIC_URL` and `INTERNAL_API_URL` on the renderer. Keep the same public API and web origin for cookie compatibility. Pass SSE without buffering. |

Use a separate staging configuration. Production requires the entire Google, Cloudinary and Razorpay groups. Rebuild the web client after origin changes. Prefer shop and API subdomains under one site. Verify sign-in with tracking protection enabled. If cookies are blocked, deploy a same-origin proxy and re-register OAuth. Never log cookies, OAuth query strings, upload URLs, payment payloads or private links.

## 2. Verify, back up and migrate

1. From the release commit, run the checks below in a clean local checkout. The integration runners need a local `mongod` and an installed Playwright Chromium. Leave `TEST_MONGO_PORT` unset outside the ephemeral CI replica set. The browser tests use local fixtures. The PDF journey also needs a supported Chrome/Chromium installation.
2. Take and restore a backup into a separate database. Compare counts for products, orders, receipts, inventory and reservations. Verify indexes and transactions. Record the current application revisions, provider settings and migration operator.
3. Use a controlled one-off server shell with the **intended database and credentials injected**. Confirm the database name independently before applying. First rehearse on the restored copy. Approve the counts, quiesce checkout, repeat on the launch database, then repeat the dry run.

```sh
(cd server && npm ci && npx tsc --noEmit && npm run build && npm test && npm run test:commerce)
(cd client && npm ci && npm run lint && npm test && npx tsc --noEmit && VITE_API_URL=/api npm run build && npm run test:commerce)
BROWSER_TEST=1 npm --prefix server run test:journey
openspec validate pre-prod-commerce-release --strict
```

```sh
cd server
npm ci --include=dev
npm run build
node dist/migrations/commerce.js
# Only after checking the target and approving the dry-run counts
node dist/migrations/commerce.js --apply
node dist/migrations/commerce.js
```

The migration uses `$exists:false` and sets only missing `fulfillmentType` on products and orders to `PRINT_CUSTOM`. A repeat dry run should show zero. It never infers ready stock, prices, prior prices, user reviews or past fees. Review any null or invalid historical types separately. It does not build indexes. Let the new API initialize its additive indexes and verify them with `getIndexes()` before accepting traffic. Check the unique owner/order review, vote, promotion-use, daily metric and order idempotency indexes and the raw activity TTL. Do not drop unrelated indexes. Stop on duplicate key errors and reconcile original records.

## 3. Configure commerce before enabling sales

- [ ] In Catalog upload licensed, genuine category and product photographs. Review names, descriptions, Hindi and Urdu line breaks, SKU, case-sensitive product slugs, shipping dimensions and weight. Keep unavailable products hidden. Open actual counts in Inventory before selling ready stock. Confirm print categories, templates, proofs and revision policies. Check the dispatch dates against the shop calendar.
- [ ] Verify the owner, founder confirmation, hours, phone, email, grievance contact, privacy, refund and delivery terms. Confirm the developer email, GitHub and Bunchly destinations. Leave LinkedIn, X and Portfolio blank in `client/src/pages/Developer.tsx` until confirmed. Set `developerHead.noindex` in `client/src/lib/pageHead.js` if indexing is unwanted.
- [ ] Obtain evidence for each genuine compare-at price. The stored prior amount covers the preceding first-tier edit only. It does not certify a 30-day minimum or a manufacturer's MRP. Review all localized campaign claims, artwork and labels. Do not publish invented savings, urgency or reviews.
- [ ] In Settings keep automatic review publication off until a moderator is assigned. Check public review photo consent and retention, anonymous activity collection, contact permissions and account assistance text. Internal notes are separate from the buyer-visible cart note.
- [ ] Configure UTC campaign dates, capped use, product order, destination, stacking and preview. Test a real selection in the cart. One eligible promotion wins by priority and stable ID. Coupon discounts reduce eligible spend first. Device, route and audience settings control the **display** of an offer. They do not create private member pricing. Use the verified cart quote for custom sizes. A cart accepts ten items and five attachments. Each job has separate delivery and payment amounts. Private print drafts and files require the open tab.
- [ ] Rehearse a linked promotion with one abandoned advance and with one paid advance. Staff must verify every linked advance before packing or printing. An expired qualifying hold cancels unstarted free gifts in confirmation or initial artwork review. For any other cancellation, check all related jobs, reconcile money already received, cancel and release outstanding siblings where appropriate, and agree a new order with the buyer if needed. Uses are counted at placement. Cancelling a job does not restore the campaign limit. Review the policy before enabling bundles.
- [ ] Confirm the fee and refund policy with the business, payment provider and accountant before enabling pass-through. Start with fees disabled and `ABSORB`. Confirm the actual [Razorpay pricing agreement](https://razorpay.com/pricing/) for each method. A 0% welcome period needs 0 bps for the estimate, 2% uses 200 bps and GST of 18% on that fee uses 1800 bps. At those standard inputs a single ₹100 online base adds ₹2.36 in additive mode or ₹2.42 in gross-up mode. Configure the contracted rate, flat paise, floor, cap, online-only flag, per-installment behavior and localized explanation. The configuration is shop-wide. It cannot detect a different method rate before the provider opens.
- [ ] Verify both eligible installments, waived pickup balance, rounded totals and receipts. A pickup counter balance cannot be paid online. An online-only charge on a balance prevents collection over the counter. A cap or rounding can change actual recovery. Confirm GST and invoicing independently. The generated receipt is not a tax invoice.

## 4. Payment and production cutover

1. Rehearse in Razorpay test mode first. Set a distinct webhook signing secret and subscribe to `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed` and `refund.failed` at `https://api.example.com/api/v1/payments/webhook`. Confirm the raw JSON body reaches Express before parsing. Test invalid signature, amount/currency mismatch, duplicates, late captures, interrupted checkout and refunds. See [Razorpay webhook validation and retries](https://razorpay.com/docs/webhooks/validate-test/). The application accepts one signing secret at a time. Plan rotation around retries and retain the old secret securely for investigation.
2. Confirm live account activation, INR capture settings and the live webhook. Replace the three test values together on the API, redeploy and verify only the intended key ID reaches the checkout. Perform an authorized low-value capture and refund with real staff. Reconcile provider statements, the webhook receipt, stock and customer view before opening sales. No live transaction was performed during local validation.
3. Issue refunds through the provider and verify evidence before confirming cancellation. For refundable fees reverse the whole receipt. For a disclosed non-refundable fee the verified remainder may equal the frozen fee. A full reversal is always honored. Other partial reversals require review. Never repeat a charge or refund solely because a request timed out. Reconcile offline payments manually.
4. Deploy API first and require HTTP 200 plus `database=connected` on both `/api/health` and `/api/v1/health`. Both can return 503. Deploy web next. Verify SSR on home, catalog, product, developer, 404 and private noindex paths. Check login return to reviews, expired session, logout, unauthorized staff denial and an authorized edit with CSRF. Verify a direct order, proof-gated order and mixed cart through fulfillment, cancellation, email and stock. Confirm private downloads, receipt printing, CSV safety and webhook replay.
5. Monitor request IDs, latency, 429s, memory, pending attempts, hold expiry, outbox age and failed jobs. Inspect uncertain provider outcomes before manual retries. If the browser reports an uncertain cart submission, check order history before changing the order or refreshing. On the small host use **View & print receipt** and browser Save as PDF. Server PDF generation requires Chromium and is limited to one concurrent render when enabled.

## 5. Scaling and rollback

[Render's free service](https://render.com/docs/free) can sleep after 15 minutes and take about a minute to wake. Its filesystem is ephemeral. Scheduled tasks and webhooks may be delayed. Check the dashboard's current compute-hour, bandwidth and storage limits before launch. Treat 512 MiB as the design ceiling. No sustained free-host load test is included here.

The following are proposed operating alerts. Set baselines with staging traffic and adjust them using production telemetry.

| Signal | Response |
| --- | --- |
| Commercial launch or forecast above 70% of web transfer allowance | Upgrade to Vercel Pro or deploy the SSR-compatible alternative above. Recheck redirects, cache headers, TLS and rollback DNS. |
| Sustained RSS over 300 MiB for 15 minutes, warm GET p95 over 1 second for 10 minutes, webhook timeouts or delayed work | Move to always-on Render Starter or an EC2 instance. Keep the old service available to drain, configure TLS and secrets, test health, then switch traffic. Load-test five-file submissions and concurrent reports before increasing concurrency. |
| More than one API replica or rate state lost on restart | First set `RATE_STORE=mongo`. For Upstash implement the `RateStore` increment with atomic expiry and a `CacheAdapter` with expiring keys. Add the new values to environment validation and wire the factories before selecting them. Use TLS, separate prefixes, short timeouts and a bounded fallback. Test limits across two processes and cache expiry. No Redis credentials or driver are required today. |
| Report load or persistent backlog, oldest ready job over two minutes | Keep one inline scheduler until a dedicated worker runs the same passes and durable claims. Extract the pass list into a worker entry point, implement `JobRunner`, rehearse stop/restart and turn web `JOB_RUNNER=disabled` only after verifying scheduling. Never leave all runners disabled. Keep the 20-event browser buffer. If moving aggregation to a queue, implement `ActivityAdapter` with durable acknowledgement and deduplication before enabling asynchronous consumption. |
| Atlas storage above 70%, repeated pool waits or indexed-query p95 over 200 ms | Check slow query plans and index sizes. Restore a backup, rehearse M0 to M10+ with the cluster's supported upgrade path, verify permissions, region, IP rules, connection URI, replica-set transactions, change streams, TTL and backups. Raise the pool only after remeasuring total connections across processes. |

**Rollback** · Pause new checkout at the ingress while leaving payment notifications reachable. Disable new campaigns and fee changes, record order IDs and compare provider evidence. Restore the previous compatible web artifact first. Keep an API that understands existing ready jobs and fee snapshots until all affected carts, stock, captures, refunds and mail claims are reconciled. Never roll back a paid ledger by deleting rows or restoring over new activity. If a restore is necessary, use a separate database, reconcile the delta and verify counts before switching. Recheck readiness and a full purchase before reopening.
