# Setup and Operations

## Requirements

- Node.js and npm (Node 18+ recommended)
- MySQL (port 3306 by default)
- Optional credentials for live payments, storage, email, SMS, KYC, push, and AI features

The web app and API are separate npm projects.

## Run locally

1. Copy `.env.example` to `.env`. Set `JWT_SECRET`, `DB_HOST`, `DB_USER`, and `DB_NAME`; normally set `DB_PASSWORD` too.
2. Start MySQL and start the API:

   ```bash
   # Run from the backend repository root
   npm install
   npm run dev
   ```

3. Copy the frontend repository `.env.example` to its `.env`, then start the app in another terminal:

   ```bash
   # Run from the frontend repository root
   npm install
   npm run dev
   ```

The API defaults to `http://localhost:4000`; Vite defaults to `http://localhost:5173`. The frontend API URL defaults to `http://localhost:4000/api` (`VITE_API_URL`).

**Database behavior:** On startup, the backend connects to MySQL, creates the configured database if needed, applies `src/config/schema.sql`, and runs migration checks. This changes the configured database. Use a disposable/local database for development and back up production before releases.

## Configuration

| Variables | Purpose |
| --- | --- |
| `PORT`, `NODE_ENV`, `FRONTEND_URL` | API port, environment behavior, and allowed production frontend origin. |
| `JWT_SECRET`, optional `JWT_EXPIRES_IN` | User token signing and lifetime. Keep the secret long, random, and server-only. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection. `DB_HOST`, `DB_USER`, and `DB_NAME` are checked at startup. |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_CALLBACK_URL`, `PAYSTACK_WEBHOOK_SECRET` | Payment initialization, browser return, and signed webhook. |
| `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloud file storage; local uploads can be used when Cloudinary is not configured. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email for verification, recovery, and notifications. |
| `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | SMS delivery; `mock` is the local default. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Browser push notifications. |
| `SMILE_ENV`, `SMILE_PARTNER_ID`, `SMILE_API_KEY`, `SMILE_CALLBACK_URL` | Smile Identity KYC; environment defaults to sandbox. |
| `GROQ_API_KEY`, `GROQ_MODEL` | AI scope, audit, and dispute-analysis features. |
| `EXCHANGE_RATE_API_KEY` | Exchange-rate provider. |
| `OTP_EXPIRY_MINUTES`, `STRICT_SSRF`, `MAX_*`, `*_TIMEOUT_MS`, `JOB_*` | OTP duration, evidence URL protection, and audit/worker limits. Defaults are in backend source. |

Use `.env.example` as the complete variable list. Never commit secrets. Any `VITE_*` value is exposed in browser assets and must not contain credentials.

## Useful commands

| Directory | Command | Purpose |
| --- | --- | --- |
| `backend repository` | `npm run dev` / `npm start` | Run API with watch / without watch. |
| `backend repository` | `node --test tests/deep_audit_dispute.test.mjs` | Run the existing audit/dispute tests. |
| `backend repository` | `node src/scripts/backupLedger.js` | Export wallet ledger snapshot and SHA-256 checksum to `backups/ledger/` (not a full DB backup). |
| `frontend repository` | `npm run dev` | Start web app. |
| `frontend repository` | `npm run lint` / `npm run build` / `npm run preview` | Lint, build, or preview frontend. |

No package defines an `npm test` script.

## Integrations and deployment

- For payments, configure Paystack keys and callback/webhook URLs; the webhook path is `/api/payments/webhook/paystack`.
- For live email, SMS, storage, KYC, push, or AI, configure the matching credentials and provider-side callback settings. Basic app startup does not verify these services.
- Build with the frontend build command (`npm run build`) and run the API with `npm start`. Set production `FRONTEND_URL` to the exact origin, use TLS where required, and keep secrets in the host's secret manager.
- The API starts audit and deadline worker loops in-process. Account for this when running multiple API replicas.
- The repository has no complete deployment manifest or migration rollback framework; review migration changes and take backups before production rollout.

## Troubleshooting

- **API exits:** check required environment values and MySQL connectivity/privileges.
- **CORS:** match production `FRONTEND_URL` exactly; local dev allows localhost ports 5173 and 5174.
- **Frontend cannot reach API:** check `VITE_API_URL`, API port, and restart Vite after changing `.env`.
- **Provider feature unavailable:** check its credentials and callback/webhook configuration.



