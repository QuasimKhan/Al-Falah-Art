# Al-Falah Art production setup

Use this guide for the **Vercel storefront and Render API** in the [deployment guide](docs/DEPLOYMENT_GUIDE.md#public-routes-on-vercel). Confirm the two hostnames in your dashboards before using them. The examples use the public URLs recorded in the repository. All credentials, email addresses and account IDs are placeholders.

[Environment variables](#1-environment-variables) · [Razorpay](#2-razorpay-payments-and-webhook) · [Brevo](#3-brevo-email) · [Launch checks](#4-launch-checks) · [Other deployment options](#5-other-deployment-options)

| Dashboard field | Value for the documented deployment |
| --- | --- |
| Storefront / Razorpay website | `https://alfalahart.vercel.app` |
| API origin | `https://al-falah-art.onrender.com` |
| Google authorized redirect URI | `https://al-falah-art.onrender.com/api/v1/auth/google/callback` |
| Razorpay webhook URL | `https://al-falah-art.onrender.com/api/v1/payments/webhook` |
| Brevo webhook | **Leave unconfigured.** This version has no Brevo webhook receiver. |

**Before taking payments**, rehearse on a separate staging API, database and storefront with Razorpay Test Mode and staff inboxes. Set the staging URLs everywhere, including Google and Razorpay. Use an always-on API for live sales. A [sleeping Render service](https://render.com/docs/free) delays webhooks and stops background jobs while asleep. Choose a [Vercel plan that permits commercial use](https://vercel.com/legal/terms).

## 1. Environment variables

Add each name and value separately in the specified dashboard. Replace every `<...>` and `example.com` value. Omit unused optional variables. Use plain values without surrounding quotes in dashboard fields. Keep real credentials in the API host's secret settings and out of Git, screenshots and frontend builds. The root `.env.example` starts with local Docker values.

### Frontend on Vercel

In [Project Settings → Environment Variables](https://vercel.com/docs/environment-variables), select **Production** and add these two values.

```dotenv
PUBLIC_URL=https://alfalahart.vercel.app
VITE_API_URL=https://al-falah-art.onrender.com/api
```

- `PUBLIC_URL` is the shop origin used for server-rendered pages and canonical links. If omitted, the build tries `https://` plus Vercel's `VERCEL_PROJECT_PRODUCTION_URL`. Set it explicitly for a custom domain.
- `VITE_API_URL` must end in exactly one `/api`. The client adds `/v1/...` to it. Using `/api/v1`, a bare host or a relative path breaks this split deployment.
- Optional `VITE_SHOP_WHATSAPP` overrides the public shop phone for chat links. Use the approved number, for example `+919876543210`. Omit to use the shop phone. Include `+` for non-Indian numbers.
- Everything under `VITE_*` is public. Checkout receives the Razorpay Key ID from the API. No payment, email, Google, Cloudinary or database credentials belong here.

Select Node.js 22.x and [set the project root](https://vercel.com/docs/builds/configure-a-build) to `client`. Allow files outside the root so the build can read `shared/`. Keep build and output overrides off. [vercel.json](client/vercel.json) runs `npm run build:vercel`. **Redeploy after changing any frontend value.**

### Backend on Render

Create a Node web service at the **repository root**. Use [Render → Environment](https://render.com/docs/configure-environment-variables) for the following values. Select a supported, patched [Node.js 22.x version](https://render.com/docs/node-version) using Render's `NODE_VERSION` setting. Use the same Node major as the web build.

| Render field | Value |
| --- | --- |
| Build command | `npm ci --prefix server --include=dev && npm run build --prefix server` |
| Start command | `npm start --prefix server` |
| Health check path | `/api/v1/health` |
| `PORT` | Keep [Render's assigned port](https://render.com/docs/web-services). The API otherwise defaults to `5000`. |

Use this template for live checkout and Brevo order messages. Generate the secrets and collect the provider credentials in the steps below before deploying. The [startup validator](server/src/config/environment.ts) requires the **complete Google, Cloudinary and Razorpay groups** in production. Email is optional at startup, so a healthy API alone cannot confirm delivery.

```dotenv
NODE_ENV=production
CLIENT_URL=https://alfalahart.vercel.app
PUBLIC_API_ORIGIN=https://al-falah-art.onrender.com
MONGO_URI=mongodb+srv://<db-user>:<encoded-password>@<cluster-host>/al-falah-art?retryWrites=true&w=majority
ADMIN_EMAIL_ALLOWLIST=owner@example.com
JWT_SECRET=<independent-random-value>
CSRF_SECRET=<independent-random-value>
OAUTH_SESSION_SECRET=<independent-random-value>

GOOGLE_CLIENT_ID=<web-client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<google-web-client-secret>
GOOGLE_CALLBACK_URL=https://al-falah-art.onrender.com/api/v1/auth/google/callback

CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<cloudinary-api-key>
CLOUDINARY_API_SECRET=<cloudinary-api-secret>

RAZORPAY_KEY_ID=rzp_live_<key-id>
RAZORPAY_KEY_SECRET=<matching-live-key-secret>
RAZORPAY_WEBHOOK_SECRET=<independent-webhook-secret>

EMAIL_TRANSPORT=brevo
BREVO_API_KEY=<standard-brevo-api-key>
BREVO_SENDER_EMAIL=orders@example.com
BREVO_SENDER_NAME=Al-Falah Art

MONGO_POOL_SIZE=6
CACHE_STORE=memory
RATE_STORE=memory
JOB_RUNNER=inline
SERVER_PDF=off
UPLOAD_CONCURRENCY=1
SHUTDOWN_GRACE_MS=25000
```

#### Where the values come from

1. **Origins.** `CLIENT_URL` must match `PUBLIC_URL`. Set `PUBLIC_API_ORIGIN` to the API's public HTTPS origin without `/api`. Omitting it in production makes the API assume the shop serves both. Customer tracking and proof links use the shop, while receipt links use the API. If domains change, update both hosts, the Google redirect and the Razorpay website and webhook together.
2. **Database.** Use a dedicated MongoDB Atlas replica set with transactions and change streams. Allow the API host to connect. Copy the [driver connection string](https://www.mongodb.com/docs/manual/reference/connection-string-formats/), include the intended database name, and percent-encode reserved characters in the database username and password.
3. **Admin access.** Put at least one verified Google email in `ADMIN_EMAIL_ALLOWLIST`. Separate additional addresses with commas. A stored admin allowlist entry overrides the environment for that address.
4. **Secrets.** Run `openssl rand -hex 32` separately for each of `JWT_SECRET`, `CSRF_SECRET`, `OAUTH_SESSION_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. Store each output privately. The first three require at least 32 characters when set. Explicitly set `CSRF_SECRET` to avoid its JWT fallback. Preserve existing production secrets across routine redeploys.
5. **Google.** Create a [Web application OAuth client](https://developers.google.com/identity/protocols/oauth2/web-server). Register the shop origin as the authorized JavaScript origin and the exact `GOOGLE_CALLBACK_URL` above as an authorized redirect URI. Copy its client ID and secret. The callback must equal `PUBLIC_API_ORIGIN` plus `/api/v1/auth/google/callback` with no trailing slash.
6. **Cloudinary.** In the production [Console → Settings → API Keys](https://cloudinary.com/documentation/developer_onboarding_faq_find_credentials), copy the cloud name, API key and API secret separately from the same product environment. Test a public catalog image and an authenticated private proof, including PDF delivery.

#### Optional backend settings

The template uses the single-instance defaults for Render. Leave the remaining settings unset unless you need the behavior below.

| Name | Value and effect |
| --- | --- |
| `MONGO_POOL_SIZE` | `6` connections maximum per process by default. Range `5`–`10`. |
| `CACHE_STORE` | `memory` or `disabled`. |
| `RATE_STORE` | `memory` for one process. Choose `mongo` to share counters across replicas. |
| `JOB_RUNNER` | Keep `inline`. `disabled` stops that process's mail, payment, refund, reservation and cleanup jobs. Keep at least one runner active. |
| `SERVER_PDF` | `off` uses browser printing. `on` needs Chromium. Defaults to `off` when the host sets `RENDER`, otherwise `on`. |
| `UPLOAD_CONCURRENCY` | `1` by default. Range `1`–`32`. Measure memory before raising it. |
| `SHUTDOWN_GRACE_MS` | `25000` milliseconds by default. Range `1000`–`120000`. Keep below the host's termination timeout. |
| `BASE_QUOTE_COMPAT_UNTIL` | Omit for strict quote checks. Only for a [temporary rollout](docs/ADMIN_OPERATIONS.md#quote-rollout), use a UTC timestamp such as `2027-01-15T12:00:00Z`. |
| `REQUESTS_PER_MINUTE` | Omit for defaults. To override specific routes, enter one JSON object with positive integers, e.g. `{"estimate":75,"checkout":15}`. Unknown keys fail startup. |
| `ENV_FILE` | Omit on Render. When running Node directly, this selects a dotenv file, e.g. `/run/secrets/api.env`. Otherwise dotenv looks in the working directory, normally `server/.env` for the server npm scripts. |

Default `REQUESTS_PER_MINUTE` values from the [server schema](server/src/config/environment.ts) are shown here for reference.

```json
{
  "analytics": 30, "reviews": 20, "catalog": 360, "estimate": 90,
  "signIn": 12, "callback": 60, "tracking": 120, "checkout": 20,
  "verify": 60, "receipt": 60, "export": 10, "upload": 20,
  "stream": 30, "read": 300, "write": 90
}
```

## 2. Razorpay payments and webhook

The shop uses [Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) with server-created Orders in **INR**. Each eligible advance or balance gets its own Razorpay order for the exact amount in paise. The [checkout code](client/src/lib/checkout.js) uses a browser success handler. No Payment Link, subscription, redirect `callback_url` or Razorpay partial-payment setting is needed.

### Step 1. Create credentials in Test Mode

1. Open the [Razorpay Dashboard](https://dashboard.razorpay.com/) for the business taking payments. Select **Test Mode**.
2. Under **Account & Settings → Websites & API keys** (sometimes **API Keys**), use the existing test pair if available, or choose **Generate Key**. Save the secret when shown. [Razorpay key management](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys) explains rotation if it has been lost.
3. Put the complete `rzp_test_...` Key ID in `RAZORPAY_KEY_ID` and its matching **Key Secret** in `RAZORPAY_KEY_SECRET` on the staging API. Paste the whole ID once, including its prefix.
4. Generate a distinct `RAZORPAY_WEBHOOK_SECRET` for staging. Save it on that API and keep the same value ready for Step 3. Deploy all three settings together and check API readiness.

### Step 2. Set automatic capture

Under **Account & Settings → Payments Capture**, choose **Automatic Capture → Change** if needed. Use **auto-capture all payments**. If prompted, use the standard **3 days** authorization window, **Refund Automatically** for uncaptured payments and **Normal Refund**, then save. Check the [capture settings](https://razorpay.com/docs/payments/payments/capture-settings) again in Live Mode.

The server credits captured payments and has no manual capture step. The authorization window does not extend a shop stock reservation. Review late captures in Admin before fulfilling the order. For the initial rollout, leave **Admin → Settings → Payment fee recovery → Enable fees** unchecked with mode `ABSORB` until you have confirmed the shop's fee policy and provider agreement.

### Step 3. Create the payment webhook

Open **Account & Settings → Website and app settings → Webhooks → + Add New Webhook**. Some dashboards show **Developers → Webhooks**. Use the [payments webhook form](https://razorpay.com/docs/webhooks/setup-edit-payments) in the same mode as the API keys.

| Field | What to enter |
| --- | --- |
| Webhook URL in Test Mode | Your public staging API origin plus `/api/v1/payments/webhook`, e.g. `https://staging-api.example.com/api/v1/payments/webhook`. |
| Webhook URL in Live Mode | `https://al-falah-art.onrender.com/api/v1/payments/webhook` if still using the documented API host. |
| Secret | Enter the exact `RAZORPAY_WEBHOOK_SECRET` for this environment. The app requires this field even if the dashboard treats it as optional. Keep the API Key Secret separate. |
| Alert Email | A monitored operations mailbox for failures and disablement alerts. |
| Active Events | Select only the six events below. |

| Select | What the app does |
| --- | --- |
| `payment.captured` | Checks the order, currency, amount and eligibility before crediting it. |
| `order.paid` | Handles the same capture without crediting it twice. |
| `payment.failed` | Records a failed attempt. A later retry may still succeed. |
| `refund.created` | Flags a matching receipt for refund checks. |
| `refund.processed` | Triggers reconciliation against provider records. |
| `refund.failed` | Triggers a status check without assuming money was returned. |

Click **Create Webhook** and confirm it is enabled. Leave `payment.authorized` unchecked. Compare the [payment](https://razorpay.com/docs/webhooks/payments), [order](https://razorpay.com/docs/webhooks/orders) and [refund](https://razorpay.com/docs/webhooks/refunds) events with the [server handler](server/src/controllers/orderPaymentController.ts).

**Routing check.** Allow public HTTPS `POST` requests with `Content-Type: application/json`. Preserve the raw body, `X-Razorpay-Signature` and `x-razorpay-event-id` through any proxy. Avoid redirects, login challenges and JSON rewriting. The [Express route](server/src/server.ts) verifies the signature before JSON parsing. Opening this URL in a browser sends a GET and cannot test it. The separate `/api/v1/payments/verify` endpoint is for the browser checkout response.

### Step 4. Test, then switch to live

1. Place an order with an online amount due on staging. Use the [Razorpay test instruments](https://razorpay.com/docs/payments/payments/test-card-details). If Test Mode offers UPI ID entry, try `success@razorpay` and `failure@razorpay` on separate attempts. Check the [web checkout testing instructions](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps).
2. Check the Razorpay webhook delivery history for HTTP 200 and match the payment ID and amount to **one** receipt in Admin. Check a failure, an interrupted checkout and a later balance payment. A successful browser callback alone does not prove the webhook worked. HTTP 202 from checkout verification means pending. Reconcile before charging again.
3. Rehearse a paid cancellation. Check for existing refunds, then issue the required test refund in Razorpay under [Transactions → Payments](https://razorpay.com/docs/payments/payments/dashboard). Once processed, use **Admin → Orders → Verify refund**. That action checks the provider record and never transfers money. Follow [refund review](docs/ADMIN_OPERATIONS.md#cancellation-and-refunds) for exceptions.
4. Complete account activation and website verification for the live storefront. Switch to **Live Mode**. Generate or retrieve the live pair (`rzp_live_...`), set a fresh webhook secret on the production API and redeploy. Verify automatic capture and create the live webhook with that secret, the live URL and the same six events. Keep test traffic on staging.
5. With business approval, run one small live payment and refund. Match the Razorpay records, webhook deliveries, shop receipt, inventory and customer balance before opening sales.

**If delivery fails**, check the mode and signing secret first for `400 Invalid signature`. A 404 typically means the host or route is wrong. Razorpay expects a 2xx response within five seconds and [retries failures for up to 24 hours](https://razorpay.com/docs/webhooks/best-practices). After persistent failures, fix the cause and re-enable the webhook. The app supports one signing secret at a time. Plan rotations around [retries signed with the old secret](https://razorpay.com/docs/webhooks/validate-test) and reconcile missed events.

## 3. Brevo email

**Recommended on Render — Brevo's HTTPS API.** The app renders order messages as HTML and plain text, then calls [`POST /v3/smtp/email`](https://developers.brevo.com/reference/send-transac-email) over HTTPS with the `api-key` header. The word `smtp` in that path does not require an SMTP key. No Brevo template ID or automation is needed.

### Step 1. Authenticate a sending domain and sender

1. In [Brevo](https://app.brevo.com/), open **Settings → Senders, Domains, IPs → Domains → Add a domain**. Use a domain whose DNS you control, such as `example.com` for `orders@example.com`. The Vercel and Render hostnames do not give you control of their parent domains.
2. Follow [Brevo domain authentication](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC). Enter the exact DNS names and values Brevo displays for the Brevo code, DKIM and DMARC. Preserve any existing DMARC policy and avoid adding a second DMARC record. Wait for authentication to succeed.
3. Under **Senders → Add a sender**, set **From name** to `Al-Falah Art` and **From email** to your real business address. Complete [sender verification](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) if prompted. Use the same values for `BREVO_SENDER_NAME` and `BREVO_SENDER_EMAIL`. If the name is omitted, the app uses the shop name.

### Step 2. Generate a standard API key

Open **Settings → SMTP & API → API Keys & MCP → Generate API key**. Name it `Al-Falah Art production`, choose **Restricted** permissions and leave **Create MCP server API key** off. Use a separate key for staging. Follow [Brevo's key creation steps](https://help.brevo.com/hc/en-us/articles/40159485019794-Create-and-manage-your-API-keys) and record any expiry date.

| [Permission resource](https://help.brevo.com/hc/en-us/articles/40158277171474-About-API-key-permissions) | Order emails only | Order emails and promotional campaigns |
| --- | --- | --- |
| Transactional email | All | All |
| Contacts | None | All |
| Email campaigns | None | All |
| Webhooks and all other resources | None | None |

Here **All** applies only to the named resource. Brevo's **Read** level cannot send or create records. Copy the generated standard key into `BREVO_API_KEY` while it is visible. If Brevo restricts requests by IP, [authorize the API service's outbound addresses](https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security).

### Step 3. Configure order emails and check delivery

1. On Render set `EMAIL_TRANSPORT=brevo`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` and `JOB_RUNNER=inline` as shown in section 1. The API key also selects Brevo by default if `EMAIL_TRANSPORT` is omitted. Omit `SMTP_*` and `BREVO_FOLDER_ID` for order emails alone. Redeploy the API.
2. **Leave Brevo webhooks empty for this app.** The [mail routes](server/src/routes/mail.ts) accept no incoming Brevo delivery events. `BREVO_WEBHOOK_SECRET` and `SMTP_KEY_NAME` are unused. Never point Brevo at the Razorpay hook, `/api/v1/mail/status` or an unsubscribe link. [Brevo delivery webhooks](https://developers.brevo.com/docs/transactional-webhooks) would need a new receiver.
3. Place a staging order using a staff inbox and check the order confirmation, tracking and receipt links. The worker checks outgoing mail every 30 seconds while running. Check **Brevo → [Transactional → Logs](https://help.brevo.com/hc/en-us/articles/360021533839-Manage-your-transactional-logs-and-email-previews)** and the mailbox for final delivery. The app records provider acceptance, which does not prove inbox delivery.
4. For problems, check **Admin → Settings → Promotions and email delivery**. Check sender verification, key permissions, sending credits, IP restrictions and worker status. For an uncertain result, match Brevo activity to the recipient, time and subject. Record the provider reference. Retry only a confirmed unsent message. Leave unclear results on hold.

### Step 4. Optional promotional campaigns

1. Enable the additional **Contacts** and **Email campaigns** permissions above. In [CRM → Contacts → Lists](https://help.brevo.com/hc/en-us/articles/5526943347858-Create-folders-and-lists-to-organize-your-contacts), open the folder dropdown, select **Create a new folder** and name it `Al-Falah Art Offers`.
2. Find its numeric **folder ID**. From a trusted shell with Node 22 and `BREVO_API_KEY` already injected, this read-only [folder lookup](https://developers.brevo.com/reference/get-folders) prints only folder names and IDs. For more than 50 folders, change `offset=0` to `offset=50`, then `100`, etc.

   ```sh
   node --input-type=module <<'JS'
   if (!process.env.BREVO_API_KEY) throw Error('BREVO_API_KEY is missing')
   const response = await fetch('https://api.brevo.com/v3/contacts/folders?limit=50&offset=0', {
     headers: { 'api-key': process.env.BREVO_API_KEY }
   })
   if (!response.ok) throw Error('Brevo HTTP ' + response.status)
   for (const { id, name } of (await response.json()).folders) console.log(id, name)
   JS
   ```

3. If the matching row says `27 Al-Falah Art Offers`, set `BREVO_FOLDER_ID=27` and redeploy. Replace `27` with your actual positive integer. The app creates a new contact list for each offer inside that folder. A list ID, template ID or folder name will not work.
4. In staging, use only opted-in test accounts. Open **Admin → Settings → Promotions and email delivery → Review campaign**. Check the audience before confirming. This sends to eligible subscribers, with no test-recipient override. The worker rechecks consent and Brevo's marketing blocklist before sending. It inserts `{{ unsubscribe }}` automatically.

### Alternative for order emails only — SMTP

Use this only on a host that permits SMTP. [Render Free blocks ports 465 and 587](https://render.com/docs/outbound-connections). In **Brevo → Settings → SMTP & API → SMTP**, copy the **SMTP login** and [generate a Standard SMTP key](https://help.brevo.com/hc/en-us/articles/7959631848850-Create-and-manage-your-SMTP-keys). Use the generated key value as the password. Its label, your account password and the API key are different values.

```dotenv
EMAIL_TRANSPORT=smtp
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=<smtp-login-shown-in-brevo>
SMTP_PASSWORD=<generated-standard-smtp-key>
SMTP_FROM=orders@example.com
```

Use the verified sender as `SMTP_FROM`. [Brevo SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) also supports port `465` for implicit TLS. This app sends plain text over SMTP. Only lowercase `smtp` explicitly forces SMTP. The [mail worker](server/src/services/communications.ts) also selects SMTP if the API key is missing and `SMTP_HOST` is present. It does not switch transports after a send failure. Promotions always need the Brevo API key, sender and folder.

## 4. Launch checks

- [ ] Replace all placeholders. Check the database name and existing queued emails before enabling workers. Deploy the API first, then the frontend. Run these read-only checks against the intended host.

  ```sh
  curl -fsS https://al-falah-art.onrender.com/api/health
  curl -fsS https://al-falah-art.onrender.com/api/v1/health
  ```

- [ ] Expect HTTP 200 with `"status":"ok"` and `"database":"connected"`. These checks cover API and database availability only.
- [ ] Sign in with Google as staff and as a customer. Refresh and save a change. If login disappears under tracking protection, check cookie blocking on the separate domains. Prefer shop and API subdomains under one site, or use a same-origin proxy.
- [ ] Confirm automatic capture, all six webhook events, one receipt per payment, and a processed refund in the correct Razorpay mode. Check for unresolved payment reviews.
- [ ] Verify actual inbox delivery, the sender address and working customer links. Check promotional opt-out separately if enabled.
- [ ] Follow [the release checklist](DEPLOYMENT_AND_SCALING.md) for backups, migration, inventory and rollback.

## 5. Other deployment options

These settings are separate from the Vercel and Render application values.

### GitHub Actions

In **Settings → Secrets and variables → Actions**, set the repository variable `ACTIVE_API_ORIGIN=https://al-falah-art.onrender.com` for the [scheduled health check](.github/workflows/keep-alive.yml). No path or trailing slash. The readiness probe runs every ten minutes even if `API_KEEP_ALIVE` is unset. Set `API_KEEP_ALIVE=true` only to add a liveness probe. Leave `DEPLOY_PROFILE` unset for Vercel and Render.

### Single-domain Node or Docker

For the [Nginx deployment](docs/DEPLOYMENT_GUIDE.md), replace the public origins with your own domain. For example, use `https://shop.example.com` for `PUBLIC_URL`, `CLIENT_URL`, `PUBLIC_API_ORIGIN` and `ACTIVE_API_ORIGIN`. Use that host for Google and Razorpay with the same paths shown above.

| Location | Settings |
| --- | --- |
| Client image build | `VITE_API_URL=/api` and optional `VITE_SHOP_WHATSAPP`. Proxy `/api` to Express. Rebuild to change bundled values. |
| Node renderer | `NODE_ENV=production`, `PORT=4173`, `PUBLIC_URL=https://shop.example.com`, `INTERNAL_API_URL=http://api:5000` for Compose or `http://localhost:5000` for the same machine. No `/api` suffix on the internal URL. |
| Production Compose and TLS | `DOMAIN=shop.example.com`, `CERTBOT_EMAIL=owner@example.com`, `AL_FALAH_IMAGE_PREFIX=ghcr.io/owner/repository`, `IMAGE_TAG=<release-commit-sha>` (defaults to `latest`). Compose fixes the API port at `5000`. |
| [Docker deployment workflow](.github/workflows/deploy.yml) only | Set the repository variable `DEPLOY_PROFILE=docker`. Supply secrets `DEPLOY_HOST` (server hostname), `DEPLOY_USER` (SSH account), `DEPLOY_SSH_KEY` (private deploy key) and `GHCR_PULL_TOKEN` (registry read token). The workflow supplies `GHCR_USERNAME` and `GHCR_TOKEN` to the remote shell. |

Keep the Compose `.env.prod` file only on the deployment host, with permissions `600`. This repository's Git ignore rules do not cover that filename. The current [production Compose file](docker-compose.prod.yml) loads it into both containers. To isolate secrets, scope the full environment file to the API and pass only public renderer settings to the web container.

### Variables to leave alone

- The build sets `VERCEL=1` for split hosting. Vite supplies `import.meta.env.PROD` and `import.meta.env.SSR`. Leave `LOCAL_DOCKER_BUILD` and `AFA_ISOLATED_BUILD` unset in production. A value of `1` enables local container behavior or ignores Vite dotenv files, respectively.
- Keep test-only controls `TEST_MONGO_PORT`, `BROWSER_TEST`, `RESTORE_TEST`, `WEB_RUNTIME_DIR`, `SCREENSHOT_DIR`, `CHROME_PATH`, `AXE_PATH`, `UI_CAPTURES` and `VIRTUAL_READER` out of production.
