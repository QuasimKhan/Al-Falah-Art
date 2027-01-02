# Al-Falah Art · v1.0.0

Mobile-first custom printing and design ordering for wedding invitations, posters, pamphlets, business print, and configurable print categories.

## Architecture

- **Web:** React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind, and React Hook Form. The home, product, catalog, About and policy pages render on the server in `client/server.mjs`. Customers can apply coupons during print setup or order review. Old `/offers` links redirect to the catalog. Product images are managed with their catalog products and shown alongside them. The same app hydrates in the browser.
- **API:** Node.js, TypeScript, Express, Mongoose, Google OAuth/Passport, cookie JWT sessions, CSRF checks, Cloudinary private assets, and Razorpay.
- **Database:** MongoDB. Local Compose starts a single-node replica set so order/payment transactions work. Production connects to MongoDB Atlas.
- The API verifies Razorpay checkout signatures and captures, processes signed webhooks and reconciles pending attempts. Online and counter payments use integer paise. See [payment recovery and historical data checks](docs/ADMIN_OPERATIONS.md#reconcile-receipts).
- Cloudinary stores private proofs and artwork behind short-lived signed links. A MongoDB outbox delivers transactional email through Brevo or explicitly selected SMTP. Administrators confirm promotional campaigns and open WhatsApp drafts manually.

## Repository layout

```text
client/src/components/    Shared layout, catalog and form controls
client/src/pages/         Public, customer and admin screens
client/src/lib/           API contracts and presentation helpers
client/server.mjs         SSR and static web server
server/src/controllers/   HTTP handlers
server/src/services/      Pricing, order state, forms and communications
server/src/models/        Mongoose domain records
server/src/routes/        Versioned API route modules
server/src/middlewares/   Authentication, CSRF and error handling
server/src/migrations/    Dry-run-first legacy migration
docs/                     Setup, operations and deployment guidance
openspec/changes/          Change proposal, specs, design and task plan
```

## Local development

1. Copy `.env.example` to `.env` and keep secrets out of Git. Set the credentials for Google, Cloudinary and Razorpay. Configure [Brevo or SMTP](docs/ADMIN_OPERATIONS.md#email-and-promotions) for email delivery. Local PDF rendering requires Chromium or Google Chrome. The API Dockerfile installs Chromium.
2. Start the local replica-set database, API, and SSR web server:

   ```bash
   docker compose up --build
   ```

3. Open `http://localhost:4173`. The API health endpoint is `http://localhost:5000/api/v1/health`.
4. For Google OAuth, register `http://localhost:5000/api/v1/auth/google/callback` as an authorized redirect URI and set the matching environment value. The Google email in `ADMIN_EMAIL_ALLOWLIST` receives admin access.

The API expects valid 32-character JWT and CSRF secrets. External credential groups are optional in development and must be complete when enabled. Production requires all configured provider groups. `.env.example` lists the supported variable names without credentials.

## Verification

```bash
cd server && npm ci && npm test && npm run build
cd ../client && npm ci && npm run lint && npm test && VITE_API_URL=/api npm run build
npx playwright install chromium
cd ../server && BROWSER_TEST=1 RESTORE_TEST=1 npm run test:journey
```

The journey test starts an isolated local MongoDB replica set with temporary data. It requires `mongod` on the path. Browser checks use Chrome or Playwright Chromium and the production client build. The optional restore rehearsal requires `mongodump` and `mongorestore`. Omit `RESTORE_TEST=1` to skip the restore step. The fixture uses test sessions, signed test events and simulated media and payment providers.

Run both Docker builds from the repository root with `docker build -f client/Dockerfile .` and `docker build -f server/Dockerfile .` so the shared API types are available. CI exercises both images and checks server-rendered catalog content and assets.

## Deployment and operations

- Use the [production setup guide](PRODUCTION_SETUP.md) for frontend and backend environment variables, Razorpay webhooks and Brevo email.
- Follow [the EC2 deployment guide](docs/DEPLOYMENT_GUIDE.md) for Atlas, DNS, HTTPS, OAuth, payment, media, mail providers, and CI setup.
- Follow [the order operations guide](docs/ADMIN_OPERATIONS.md) for proofs, revisions, pickup, courier, balances, and customer records.
- Run a dry-run migration and retain a verified backup as described in [legacy migration and recovery](docs/LEGACY_MIGRATION.md).
- Use [the staging rollout rehearsal](docs/RELEASE_REHEARSAL.md) before enabling a release.

The public footer shows the configured shop contact and address, copyright, `Developed by Quasim`, and `v1.0.0`.
