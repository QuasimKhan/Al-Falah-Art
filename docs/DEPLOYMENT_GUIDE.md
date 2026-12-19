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

The script switches Nginx to the HTTPS template and checks `/api/v1/health` after Certbot succeeds. The production template redirects HTTP to HTTPS, routes `/api/` to Express and `/` to the React SSR server, and permits uploads up to 20 MB. Renew certificates periodically with the same webroot Certbot method, then reload Nginx.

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
