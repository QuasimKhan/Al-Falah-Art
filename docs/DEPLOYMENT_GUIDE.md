# EC2 deployment guide

This guide deploys the Al-Falah Art web renderer, API, and Nginx reverse proxy on one Ubuntu EC2 host. MongoDB runs on Atlas. Keep all credentials in the host environment file or GitHub Actions secrets; never put them in an image or repository.

## 1. Create the production services

1. Create an AWS account and an Ubuntu 24.04 LTS EC2 instance. Use at least 2 vCPU and 4 GB RAM for the first production instance, with encrypted EBS storage and automatic security updates.
2. Create an SSH key pair. In the instance security group allow inbound TCP 22 only from the operator's fixed IP, and TCP 80 and 443 from the internet. Do not expose MongoDB port 27017.
3. Create a MongoDB Atlas replica-set cluster in a nearby region. Add the EC2 public IP to Atlas Network Access, create a least-privilege database user, and copy the SRV connection URI. Atlas must support transactions.
4. Create a Cloudinary account and enable authenticated raw PDF delivery and support PNG, JPEG and WebP images. Create Razorpay test credentials first, then switch to live credentials after the owner has completed a test payment and refund.
5. Create Google OAuth web credentials. Add `https://YOUR_DOMAIN/api/v1/auth/google/callback` to Authorized redirect URIs. Add the production domain as an authorized origin. Use verified owner email addresses in `ADMIN_EMAIL_ALLOWLIST`.
6. Verify a sender in Brevo and configure [transactional messages and promotions](ADMIN_OPERATIONS.md#email-and-promotions). SMTP installations can select `EMAIL_TRANSPORT=smtp` for order messages.

## 2. Point the domain and install Docker

Create an `A` record for the root domain and, if desired, `www` pointing to the EC2 public IP. Wait for DNS propagation. SSH into EC2 and install Docker Engine and the Compose plugin using Docker's official Ubuntu instructions. Add the deploy user to the `docker` group, then reconnect.

Clone the repository into `/opt/al-falah-art` and copy `.env.example` to `.env.prod`. Set:

- `NODE_ENV=production`, `CLIENT_URL=https://YOUR_DOMAIN`, and `PUBLIC_URL=https://YOUR_DOMAIN`.
- `MONGO_URI` to the Atlas `mongodb+srv://` URI. URL-encode reserved characters in the database password.
- Three independent random secrets for `JWT_SECRET`, `CSRF_SECRET`, and `OAUTH_SESSION_SECRET` (at least 32 characters each).
- `ADMIN_EMAIL_ALLOWLIST` to comma-separated verified Google emails.
- The complete Google OAuth, Cloudinary and Razorpay groups from `.env.example`. Set the chosen email credentials on the server. Keep API secrets out of the Vite build.
- `DOMAIN=YOUR_DOMAIN`, `CERTBOT_EMAIL=OWNER_EMAIL`, `AL_FALAH_IMAGE_PREFIX=ghcr.io/OWNER/REPOSITORY`, `VITE_API_URL=/api`, and the optional international-format `VITE_SHOP_WHATSAPP`.

Protect the file with `chmod 600 .env.prod`. Confirm `CLIENT_URL`, `GOOGLE_CALLBACK_URL`, and the Google Cloud redirect URI match exactly. Configure the Razorpay webhook URL as `https://YOUR_DOMAIN/api/v1/payments/webhook` and enable captured-payment events.

## 3. Bootstrap HTTPS

For the first start, the Let's Encrypt certificate does not exist yet. Publish the initial images through the GitHub Actions workflow, then start with the HTTP-only bootstrap Nginx template. The script reads the plain `DOMAIN`, `CERTBOT_EMAIL`, image prefix, and tag values from `.env.prod` without printing credentials:

```bash
cd /opt/al-falah-art
chmod +x scripts/bootstrap-tls.sh
./scripts/bootstrap-tls.sh
```

The script switches Nginx to the HTTPS template and checks `/api/v1/health` after Certbot succeeds. The production template redirects HTTP to HTTPS, routes `/api/` to Express and `/` to the React SSR server, and limits the complete request body to 102 MiB. Renew certificates periodically with the same webroot Certbot method, then reload Nginx.

## 4. Configure CI/CD

Add these repository Actions secrets:

- `DEPLOY_HOST`: EC2 public DNS name or IP.
- `DEPLOY_USER`: restricted deployment account.
- `DEPLOY_SSH_KEY`: private SSH key for that account.
- `GHCR_PULL_TOKEN`: GitHub token with read-only package access on EC2.

The workflow itself uses `GITHUB_TOKEN` to push tagged web/API images to GHCR. Install the repository's Compose files in `/opt/al-falah-art`, set `.env.prod`, and ensure the EC2 account can run Docker. Push to `main`: CI runs client/server tests and builds first, then publishes images and performs a health-checked SSH deployment. On a failed health check it restores the last successful image tag.

## 5. First release checks

1. Open the homepage and a product URL without signing in. Product HTML should contain its title, description, canonical URL, and server-rendered product content.
2. Sign in with an allowlisted owner Google account; confirm a customer Google account cannot open `/admin` or `/api/v1/admin/*`.
3. Complete a Razorpay test payment. Check the immediate verification and replay the signed webhook. Confirm that the same reference is credited once, the outstanding balance agrees on both screens and the production stage still requires proof approval.
4. Upload a reference and proof, confirm anonymous access to their Cloudinary assets fails, and confirm signed URLs expire.
5. Test failed delivery and retry with a staging mailbox. If promotions are enabled, use a dedicated test audience. Confirm a marketing opt-out in Brevo and an account opt-out both exclude the respective addresses at dispatch. The worker reads contact status from Brevo without a webhook.
6. Check `/api/v1/health` returns `version: 1.0.0` and `database: connected`.

Back up Atlas before migrations and releases. Follow [the rollout rehearsal](RELEASE_REHEARSAL.md) and [legacy recovery steps](LEGACY_MIGRATION.md) before the first production order.

## Request diagnostics

Correlate the API response's `X-Request-ID` with the API log requestId and the edge log api_id. Only the server's route template, method, status, outcome and elapsed time are available in request diagnostics. Unknown paths use a fixed label. The two Nginx profiles override combined logging and suppress per-host error text because it embeds unredacted request lines. Use status, duration and request IDs for investigation. Keep server startup diagnostics available.

Check the upstream hosting provider and log collectors separately. Exclude full URLs, query strings, referer, cookies, credentials, customer input, signed links, and provider response bodies. Run the diagnostics test with synthetic values and check the deployed proxy logs with synthetic requests before enabling traffic.

### Browser and API origins

Use one profile end to end. The web origin is CLIENT_URL and, for SSR, PUBLIC_URL. Include no path, query, fragment or credentials. The public API origin excludes /api. INTERNAL_API_URL is the private SSR upstream only.

| Profile | Web origin | PUBLIC_API_ORIGIN | VITE_API_URL |
| --- | --- | --- | --- |
| Local development | http://localhost:5173 or port 4173 for Compose | http://localhost:5000 by default | http://localhost:5000/api |
| HTTPS reverse proxy | https://shop.example.org | defaults to the web origin | /api |
| Separate Vercel and Render sites | https://shop.example.org | https://api.example.net | https://api.example.net/api |

Set GOOGLE_CALLBACK_URL and Google's registered redirect to the public API origin plus exactly /api/v1/auth/google/callback. Forward the public Host and HTTPS scheme from the trusted ingress. Keep the API behind that ingress. Preserve the configured client origin on credentialed requests. Build the proxy profile with `VITE_API_URL=/api npm run build` even if a development .env exists. Vercel builds require an absolute HTTPS API base. Never use the local Docker exception in production.

Check /api/v1/health for JSON at the external API, then sign in and check /api/v1/auth/me and a protected edit on staging. A guest 401 before sign-in is normal. If the redirect succeeds but the browser blocks the API cookies, use the same-origin proxy or allow site cookies and retry explicitly. An HTML response indicates a web fallback or incorrect API base. Do not record raw callback addresses or cookies.

### API capacity

Both instances must share MongoDB, JWT signing settings, a trusted ingress and the same capacity configuration. Check the expiry index on requestcapacities before rollout. Counters use one-minute windows per verified subject or trusted client IP. Set REQUESTS_PER_MINUTE to a JSON object of positive integer overrides, for example `{"estimate":90,"receipt":60,"signIn":12}`. See requestLimits in server/src/config/environment.ts for all names and defaults. The payment webhook uses the raw-body route before the counters. Health and logout remain available during storage trouble.

UPLOAD_CONCURRENCY defaults to two simultaneous multipart requests across the deployment. Allow memory for five 20 MiB files per order plus processing overhead. Lower this to one for smaller instances. Check Retry-After on 429 and confirm expired slots recover after a process exit. Preserve the request size cap at the edge.

### Draining the API

Set SHUTDOWN_GRACE_MS below the platform termination window. The default is 25 seconds. On TERM or INT the API rejects new requests, stops worker scheduling, closes event streams and drains active requests and passes before closing MongoDB. A forced exit leaves claims for lease recovery. Test SIGTERM during each pass on staging, confirm readiness fails during drain and verify the same business event produces one recipient notification after restart. Review interrupted dispatches before authorizing any retry.
### Public routes on Vercel

The active split profile serves the storefront from Vercel and the API from Render. Set the Vercel project root to `client`, include the sibling `shared` directory and use the repository build command from `vercel.json`. Clear dashboard overrides for the output directory and build command. Configure these public values before building.

| Host | Setting | Active public value |
| --- | --- | --- |
| Vercel | `PUBLIC_URL` | `https://alfalahart.vercel.app` |
| Vercel | `VITE_API_URL` | `https://al-falah-art.onrender.com/api` |
| Render | `CLIENT_URL` | `https://alfalahart.vercel.app` |
| Render | `PUBLIC_API_ORIGIN` | `https://al-falah-art.onrender.com` |

Use separate preview values with matching CORS and OAuth settings for browser journeys. If PUBLIC_URL is omitted the build uses VERCEL_PROJECT_PRODUCTION_URL. A change of public origin requires a rebuild. The Node 22 build packages HTML and SSR dependencies into one function using the [Vercel Build Output API](https://vercel.com/docs/build-output-api/primitives). Only client assets enter the static tree. The isolated smoke test uses a fixture API and fails the build if rendering fails.

Before promotion, verify direct visits and refreshes on home, catalog, a real product, account orders, enquiry and Admin login. Verify robots and sitemap contain the expected origin. Expect 404 and noindex on missing products and 503 with Retry-After on catalog outage. Check the API readiness response, a browser sign-in round trip, scheduled worker activity and a fixture receipt PDF on staging. Workers need an active Render process. PDF creation needs Chromium at a supported executable path. A preview build cannot confirm these runtime settings.

GitHub Actions validates both builds. Publishing Docker images and running the SSH deployment require the explicit repository variable `DEPLOY_PROFILE=docker`. Leave it unset for the split profile. Roll back through the relevant hosting provider to a previously verified deployment if the direct-route or session checks fail.

### Release contract checks

Deploy the version-aware checkout and staff clients alongside the API. Keep BASE_QUOTE_COMPAT_UNTIL unset for strict checks. See [order operations](ADMIN_OPERATIONS.md) for the optional bounded rollout window. Check [request contracts](CHECKOUT_RECORDS_API.md) against a staging fixture before enabling customer traffic.

Verify a test message in a local mail sink. In both formats the receipt uses the public API origin and returns HTML. The proof, customer tracking and staff links use the shop origin. Use separate accounts to verify the owner and staff routes. Check invalidated tracking and receipt links after renewal. Do not send test messages to customers.

### Active API checks

Set the Actions repository variable `ACTIVE_API_ORIGIN` to the canonical public HTTPS API origin, without a path or trailing slash. For a single-host Nginx installation this is the public domain. For a split deployment use the approved API host. Update it at cutover and rollback. An absent or invalid value fails the scheduled check without contacting a default host. Set `API_KEEP_ALIVE=true` only when a liveness ping to that same host is wanted. No other origin is pinged.

The ten-minute workflow optionally checks process liveness at `/api/health`, then requires HTTP 200, status ok and a connected database at `/api/v1/health`. Each request times out after 20 seconds and refuses redirects. Readiness failure raises a workflow error. Assign an operator to watch failed runs and verify receipt during staging. The Compose deployment gate and API container use the versioned endpoint. A disconnected database must block rollout even if process liveness is green.

### Upload sizes

One MiB is 1,048,576 bytes. The smallest limit along the selected route applies. File validation is separate from the whole multipart request. The API accepts up to 40 text fields at 128 KiB each, 45 parts in total, and field names up to 80 bytes. Keep space for boundaries, part headers, filenames and form data.

| API route under /api/v1 | Multipart name | Per file | Count |
| --- | --- | --- | --- |
| POST admin/catalog/uploads | image | 10 MiB, public JPEG, PNG or WebP | 1 per request, including each gallery upload |
| POST orders or enquiries | attachments | 20 MiB, private JPEG, PNG, WebP or PDF | up to 5 |
| POST orders/:id/artwork | artwork | 20 MiB, private | 1 |
| POST admin/orders/:id/proofs | proof | 20 MiB, private | 1 |
| PATCH enquiries/admin/:id/proof | proofImage | 20 MiB, private | 1 |
| POST admin/catalog/templates/upload | template | 20 MiB, private | 1, public preview sent separately |

The production HTTPS Nginx location inherits 102M. Five full-size private files use 100 MiB and leave 2 MiB for everything else. Two 15 MiB files fit. Bootstrap HTTP has 20M and is only for certificate setup. Even one full 20 MiB file exceeds that request ceiling after framing. Express's 100 KiB JSON parser does not parse multipart. A 413 can come from Nginx or the app. Reduce file sizes, retain required artwork and retry together. Check the hosting path before retrying an unchanged request. Invalid types or excess file count return 400.

Verify the public route, any CDN or web rewrite, API host and media account separately in staging. Record the first rejecting layer, status, total bytes and timeout. The limits above describe the repository configuration. No Render or Vercel account limit is inferred. A direct browser request to the API bypasses a web host body limit only if the actual network route does.
