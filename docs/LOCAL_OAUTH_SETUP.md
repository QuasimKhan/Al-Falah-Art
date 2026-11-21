# Local Google sign-in setup

Google sign-in is used for both customers and administrators. Customers receive the `customer` role by default. Admin access is granted only to verified Google accounts listed in `ADMIN_EMAIL_ALLOWLIST` or in the admin allowlist managed by the server.

## Google Cloud credentials

1. Create or select a Google Cloud project and configure its OAuth consent details.
2. Create an OAuth client ID for a web application.
3. Add `http://localhost:5173` as an authorized JavaScript origin if the console requests one.
4. Add this exact authorized redirect URI:

   ```text
   http://localhost:5000/api/v1/auth/google/callback
   ```

The callback URI configured in Google Cloud must exactly match `GOOGLE_CALLBACK_URL`, including scheme, host, path, and trailing slash. See Google's [OAuth 2.0 web-server application guide](https://developers.google.com/identity/protocols/oauth2/web-server) for the current client and redirect-URI requirements.

## Environment values

Create `server/.env` for the API:

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/al-falah-art
JWT_SECRET=replace-with-a-random-secret-at-least-32-characters
CSRF_SECRET=replace-with-a-different-random-secret-at-least-32-characters
OAUTH_SESSION_SECRET=replace-with-another-random-secret-at-least-32-characters
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/callback
ADMIN_EMAIL_ALLOWLIST=owner@example.com
```

Use separate random secrets for JWT signing, CSRF tokens, and the temporary OAuth session. Do not commit `server/.env` or share the Google client secret. The local admin email must be an account whose Google email is verified.

Create `client/.env.local`:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Run MongoDB, then start the API and web client in separate terminals:

```bash
cd server && npm run dev
```

```bash
cd client && npm run dev
```

Open `http://localhost:5173`. Public pages and catalog browsing work without sign-in. Google sign-in starts when a customer proceeds to customization or chooses Sign in. If an unauthenticated customer starts an order, the app stores only product, design selection, quantity, delivery mode, and offer code in that tab's session storage; invitation text, contact details, and uploaded files are excluded. The OAuth callback returns the customer to `/enquiry` and restores the saved choices.

The application requests only the Google profile and email scopes. It does not retain Google access or refresh tokens.
