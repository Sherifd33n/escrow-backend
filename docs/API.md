# Lumbrr Codebase and API Guide

This guide explains the application, how to run it, and every HTTP route currently mounted by the backend. Route details are based on `src/app.js` and `src/routes/`. Check the route handler or Postman collection for exact request fields and response bodies; those contracts can be more detailed than this map.

## What the project contains

Lumbrr is an escrow platform for clients, service providers, and administrators. The browser app is React/Vite, the API is Express, and MySQL stores users, deals, wallet activity, evidence, reviews, and audit/dispute records. Paystack and other providers supply optional payments, file storage, messaging, KYC, push, and AI services.

| Area | Location | What belongs there |
|---|---|---|
| Browser app | `<frontend-repository>/src/` | Authentication, role dashboards, settings, wallet, deal and admin screens. |
| Shared API client | `<frontend-repository>/src/utils/api.js` | Base URL, user token, JSON and multipart request handling. Use these wrappers for normal frontend requests. |
| Push integration | `<frontend-repository>/src/utils/usePushNotifications.js` | Browser push subscription endpoints. |
| API route mounts | `src/app.js` | Maps URL prefixes to route modules and configures middleware. |
| HTTP handlers | `src/routes/` | Input parsing, access checks, and endpoint responses. |
| Business rules | `src/core/`, `src/services/` | Escrow state changes, permissions, ledger, payments, evidence, audits, disputes, notifications. |
| Database | `src/config/` | MySQL connection, schema, and startup migrations. |

Main app roles are `client`, `provider`, and `admin`. The client creates/funds deals and reviews work; the provider completes assigned work and submits deliverables; the admin manages users, deals, verification queues, and disputes. The API remains authoritative for access, state changes, and money.

## Run locally

Requirements: Node.js/npm and MySQL.

1. Copy `.env.example` to `.env`; set at least `JWT_SECRET`, `DB_HOST`, `DB_USER`, `DB_NAME`, and usually `DB_PASSWORD`.
2. From the backend repository root, run `npm install`, then `npm run dev`.
3. Copy `<frontend-repository>/.env.example` to `<frontend-repository>/.env`. Set `VITE_API_URL` if needed; its default is `http://localhost:4000/api`.
4. In `<frontend-repository>/`, run `npm install`, then `npm run dev`.

The API defaults to `http://localhost:4000`; Vite defaults to `http://localhost:5173`. The frontend is a separate repository, so start it from its own checkout. Backend startup creates/checks the configured database and applies schema/migration changes. Use a local development database. Refer to `docs/SETUP.md` for environment variables, integrations, deployment, and troubleshooting.

## Using the API

- For the browser app, add paths to the configured base URL (`VITE_API_URL`) and use the existing request wrappers in `<frontend-repository>/src/utils/api.js`. Do not hard-code a second API base or put secrets in `VITE_*` variables.
- Most signed-in endpoints require `Authorization: Bearer <user JWT>`. The API client adds this token. Admin routes also enforce the `admin` role.
- Partner endpoints under `/api/v1/escrows` require an API key, supplied as `Authorization: Bearer <key>` or `X-API-Key: <key>`.
- Payment webhooks are server-to-server and verify provider signatures; they are not called by a user page.
- File uploads use `multipart/form-data`; do not set the multipart `Content-Type` manually because the browser must add its boundary.
- `:id`, `:reference`, and other colon-prefixed parts are URL parameters. Encode dynamic values when constructing URLs.
- `lumbrr_v1_api.postman_collection.json` provides request examples, especially for partner APIs. Keep it in sync when routes change.

## Complete route list

Paths below are relative to `http://localhost:4000` (or the deployed API origin). `JWT` means a user bearer token; `Admin JWT` means a JWT with the admin role. “Public” means no user JWT; provider webhooks still require signature validation.

### Service check and authentication

| Method | URL | Access | Use |
|---|---|---|---|
| GET | `/` | Public | Confirm that the API process responds. |
| POST | `/api/auth/signup` | Public | Register an account. |
| POST | `/api/auth/login` | Public | Sign in; may begin OTP/2FA verification. |
| POST | `/api/auth/verify-2fa` | Public with challenge | Complete a 2FA login challenge. |
| POST | `/api/auth/verify-otp` | Public with challenge | Verify a signup/login OTP. |
| POST | `/api/auth/resend-otp` | Public with challenge | Request another OTP. |
| POST | `/api/auth/forgot-password` | Public | Start password recovery. |
| POST | `/api/auth/reset-password` | Public with reset token | Set a new password. |
| GET | `/api/auth/me` | JWT | Load the current signed-in user. |
| POST | `/api/auth/logout` | JWT | End/revoke the current session. |

Use these from the login, signup, verification, and recovery screens; see `src/routes/auth.js` and the frontend auth components for field names and flow.

### Profile, security, KYC, portfolio, and reviews (`/api/users`)

All routes below require JWT unless Admin JWT is stated.

| Method | URL | Access | Use |
|---|---|---|---|
| GET, PATCH | `/api/users/profile` | JWT | Read or update the caller’s profile. |
| POST | `/api/users/phone/send-otp` | JWT | Send phone verification code. |
| POST | `/api/users/phone/verify` | JWT | Verify the phone code. |
| POST | `/api/users/portfolio/submit`, `/api/users/portfolio/verify` | JWT | Submit portfolio details for review. |
| GET | `/api/users/portfolio/queue` | Admin JWT | List portfolio submissions to review. |
| PATCH | `/api/users/portfolio/approve/:userId`, `/api/users/portfolio/reject/:userId` | Admin JWT | Approve/reject a portfolio submission. |
| PATCH | `/api/users/change-password` | JWT | Change password while signed in. |
| POST | `/api/users/2fa/send-otp` | JWT | Send code used to enable/disable 2FA. |
| POST | `/api/users/2fa/enable`, `/api/users/2fa/disable` | JWT | Turn 2FA on/off after verification. |
| DELETE | `/api/users/profile` | JWT | Request account deletion. |
| GET | `/api/users/sessions` | JWT | List active sessions. |
| DELETE | `/api/users/sessions/:id` | JWT | Revoke a session. |
| POST | `/api/users/kyc/submit` | JWT | Submit KYC documents (`multipart/form-data`). |
| GET | `/api/users/kyc/status` | JWT | Read own verification status. |
| POST | `/api/users/kyc/reset` | JWT | Reset/resubmit own KYC flow where permitted. |
| PATCH | `/api/users/kyc` | Admin JWT | Admin KYC update operation. |
| GET | `/api/users/kyc/queue` | Admin JWT | List KYC submissions for review. |
| PATCH | `/api/users/kyc/approve/:id`, `/api/users/kyc/reject/:id` | Admin JWT | Approve/reject a KYC submission. |
| PATCH, DELETE | `/api/users/kyc/submissions/:id` | Admin JWT | Update or remove a KYC submission. |
| GET | `/api/users/:id/reviews` | JWT | Read reviews for a user. |

These routes are used by account settings, verification screens, and admin review queues. A successful request can still be restricted by ownership, KYC policy, or current account state.

### Deals, escrow, milestones, evidence, disputes, and reviews (`/api/transactions`)

All routes require JWT. The backend checks the user’s role in the deal and the allowed state transition.

| Method | URL | Use |
|---|---|---|
| GET, POST | `/api/transactions` | List the caller’s deals; create a deal. |
| GET | `/api/transactions/:id` | Load a deal and its detail. |
| GET | `/api/transactions/:id/history` | Read its state/activity history. |
| PATCH | `/api/transactions/:id/scope` | Update agreed scope/acceptance details. |
| POST | `/api/transactions/:id/scope/request-changes` | Request changes to scope. |
| PATCH | `/api/transactions/:id/status` | Request an allowed deal status transition. |
| POST | `/api/transactions/:id/cancel` | Cancel a deal where policy allows. |
| POST | `/api/transactions/:id/milestones` | Add a milestone. |
| PATCH | `/api/transactions/milestones/:id/status` | Update a milestone status. |
| POST | `/api/transactions/milestones/:id/pay` | Fund/pay a milestone. |
| POST | `/api/transactions/:id/release-escrow` | Release escrow funds when eligible. |
| POST | `/api/transactions/:id/dispute` | Open a dispute. |
| GET | `/api/transactions/:id/dispute` | Read dispute details. |
| PATCH | `/api/transactions/:id/dispute/resolve` | Resolve a dispute if authorized. |
| POST, GET | `/api/transactions/:id/review` | Submit/read a deal review. |
| POST | `/api/transactions/evidence/upload` | Upload evidence or deliverable (`multipart/form-data`, file field `file`). |

The client and provider dashboards call these flows from deal lists/details, scope and milestone dialogs, deliverable submission, audit, dispute, and review components. Check `<frontend-repository>/src/pages/dashboard/` and `<frontend-repository>/src/components/dashboard/` before adding another caller.

### Wallet, payments, bank accounts, and withdrawals

| Method | URL | Access | Use |
|---|---|---|---|
| GET | `/api/wallet` | JWT | Get own wallet balance/summary. |
| POST | `/api/wallet/deposit`, `/api/wallet/withdraw`, `/api/wallet/transfer` | JWT | Start wallet deposit, withdrawal, or transfer. |
| GET | `/api/wallet/history`, `/api/wallet/statement`, `/api/wallet/export` | JWT | Browse, download, or export wallet activity. |
| POST | `/api/payments/initialize` | JWT | Initialize a Paystack payment. |
| GET | `/api/payments/verify/:reference` | JWT | Verify payment status on the server. |
| POST | `/api/payments/sync-pending` | JWT | Reconcile the caller’s pending payment records. |
| GET | `/api/payments/history` | JWT | List own payments. |
| POST | `/api/payments/webhook/paystack` | Paystack signature | Receive verified Paystack events; called by Paystack, not the browser. |
| GET | `/api/bank-accounts/banks` | JWT | List supported banks. |
| GET | `/api/bank-accounts/resolve` | JWT | Resolve/validate account details. |
| POST, GET | `/api/bank-accounts` | JWT | Add a payout account or list own accounts. |
| PATCH | `/api/bank-accounts/:id/default` | JWT | Set a payout account as default. |
| DELETE | `/api/bank-accounts/:id` | JWT | Remove own payout account. |
| POST, GET | `/api/withdrawals` | JWT | Request withdrawal or list own requests. |

Used by wallet, deposit, payout, and account screens. Always verify payments through the server; a browser redirect alone does not prove funds were received.

### Admin operations (`/api/admin`)

All routes require Admin JWT.

| Method | URL | Use |
|---|---|---|
| GET | `/api/admin/dashboard` | Admin summary metrics. |
| GET, DELETE | `/api/admin/transactions`, `/api/admin/transactions/:id` | List or delete a transaction as an admin operation. |
| GET, DELETE | `/api/admin/users`, `/api/admin/users/:id` | List or delete a user. |
| POST | `/api/admin/users/:id/subscribe`, `/api/admin/users/:id/cancel-subscription` | Manage a user subscription. |
| GET | `/api/admin/disputes`, `/api/admin/disputes/:id` | List disputes or inspect one. |
| GET, POST | `/api/admin/disputes/:id/ai-analysis` | Read or generate AI dispute analysis. |
| PATCH | `/api/admin/disputes/:id/review`, `/api/admin/disputes/:id/resolve` | Record review or resolve a dispute. |
| GET, DELETE | `/api/admin/reviews`, `/api/admin/reviews/:id` | List or remove reviews. |
| GET | `/api/admin/payments`, `/api/admin/withdrawals` | Review payments and withdrawal requests. |
| POST | `/api/admin/impersonate/:userId` | Start an authorized user impersonation session. |

Used only by the admin dashboard (`<frontend-repository>/src/components/dashboard/AdminPanel.jsx`). These operations can affect user access, financial records, or dispute outcomes; preserve backend audit and permission checks.

### AI, audit jobs, subscriptions, and exchange rates

| Method | URL | Access | Use |
|---|---|---|---|
| POST | `/api/ai/scope`, `/api/v1/escrows/ai/scope` | JWT / partner key | Generate a draft project scope. |
| POST | `/api/ai/audit` | JWT | Start an audit for a transaction. |
| GET | `/api/ai/audits/:transactionId` | JWT | Read audit results for a transaction. |
| POST | `/api/audit-jobs` | JWT | Queue an audit job. |
| GET | `/api/audit-jobs/:jobId` | JWT | Poll job state/result. |
| POST | `/api/audit-jobs/:jobId/cancel` | JWT | Cancel an eligible job. |
| GET | `/api/subscriptions/plans` | Public | List subscription plans. |
| POST | `/api/subscriptions/webhook` | Signed provider event | Process subscription payment event. |
| GET | `/api/subscriptions/current`, `/api/subscriptions/entitlements` | JWT | Read own subscription and feature limits. |
| POST | `/api/subscriptions/initiate-payment` | JWT | Start subscription payment. |
| POST | `/api/subscriptions/verify-payment/:reference` | JWT | Verify subscription payment. |
| POST | `/api/subscriptions/cancel`, `/api/subscriptions/cancel-pending-downgrade` | JWT | Cancel current plan or pending downgrade. |
| GET | `/api/exchange-rate` | Public | Fetch exchange-rate information. |

AI output is advisory; the authenticated transaction workflow still decides whether a state change is allowed. The audit worker processes queued work asynchronously.

### Notifications and protected files

| Method | URL | Access | Use |
|---|---|---|---|
| GET | `/api/notifications` | JWT | List notifications. |
| GET | `/api/notifications/unread-count` | JWT | Get unread count. |
| GET | `/api/notifications/vapid-key` | JWT | Fetch the public key for browser push setup. |
| POST, DELETE | `/api/notifications/subscribe` | JWT | Create or remove browser push subscription. |
| GET | `/api/notifications/stream` | JWT | Open the authenticated Server-Sent Events (SSE) stream. |
| PATCH | `/api/notifications/read-all`, `/api/notifications/:id/read` | JWT | Mark notifications read. |
| DELETE | `/api/notifications/:id` | JWT | Delete a notification. |
| GET, HEAD | `/api/files/*path`, `/uploads/*path` | JWT plus file authorization | Retrieve an uploaded file when caller is authorized. |

Push setup lives in `<frontend-repository>/src/utils/usePushNotifications.js`; the SSE stream is used for live in-app events. File retrieval is authorized against the related KYC or deal evidence. Upload paths vary with the feature that created the file.

### Developer keys and partner escrow API

Manage partner credentials from the developer dashboard. Key management routes require user JWT; partner routes use a generated partner key.

| Method | URL | Access | Use |
|---|---|---|---|
| GET, POST | `/api/developer/keys` | JWT | List or create partner API keys. |
| DELETE | `/api/developer/keys/:id` | JWT | Revoke a key. |
| PATCH | `/api/developer/keys/:id/webhook` | JWT | Configure the key’s webhook destination/settings. |
| POST | `/api/developer/keys/:id/test-webhook` | JWT | Send a test delivery. |
| GET, POST | `/api/v1/escrows` | Partner key | List or create escrows. |
| GET | `/api/v1/escrows/:id` | Partner key | Retrieve one escrow. |
| POST | `/api/v1/escrows/:id/payment-link` | Partner key | Create a payment link. |
| GET | `/api/v1/escrows/payments/verify/:reference` | Partner key | Verify a payment reference. |
| PATCH | `/api/v1/escrows/:id/status` | Partner key | Request an allowed status update. |
| POST | `/api/v1/escrows/:id/release`, `/api/v1/escrows/:id/cancel` | Partner key | Release or cancel if policy permits. |
| POST | `/api/v1/escrows/:id/milestones` | Partner key | Add a milestone. |
| PATCH, DELETE | `/api/v1/escrows/:id/milestones/:milestoneId` | Partner key | Update or remove a milestone. |
| POST | `/api/v1/escrows/:id/milestones/:milestoneId/fund` | Partner key | Fund a milestone. |
| PATCH | `/api/v1/escrows/:id/milestones/:milestoneId/status` | Partner key | Change milestone status. |
| GET, PATCH | `/api/v1/escrows/:id/scope` | Partner key | Read or update scope. |
| POST | `/api/v1/escrows/:id/scope/request-changes` | Partner key | Request scope changes. |
| POST | `/api/v1/escrows/evidence/upload` | Partner key | Upload evidence (`multipart/form-data`, field `file`). |
| POST, GET | `/api/v1/escrows/:id/ai/audit`, `/api/v1/escrows/:id/ai/audits` | Partner key | Start or list escrow audits. |
| POST, GET | `/api/v1/escrows/:id/dispute` | Partner key | Open or read a dispute. |
| PATCH | `/api/v1/escrows/:id/dispute/resolve` | Partner key | Resolve where permitted. |
| GET | `/api/v1/escrows/:id/history` | Partner key | Read escrow history. |
| POST, GET | `/api/v1/escrows/:id/reviews` | Partner key | Create or list reviews. |
| GET | `/api/v1/escrows/wallet`, `/api/v1/escrows/wallet/bank-accounts`, `/api/v1/escrows/wallet/withdrawals` | Partner key | Read partner wallet, payout accounts, and withdrawal requests. |
| POST | `/api/v1/escrows/wallet/bank-accounts`, `/api/v1/escrows/wallet/withdraw` | Partner key | Add payout account or request withdrawal. |
| GET | `/api/v1/escrows/webhooks/deliveries` | Partner key | Review webhook delivery attempts. |
| POST | `/api/v1/escrows/webhooks/deliveries/:deliveryId/retry` | Partner key | Retry a failed delivery. |

Use the Postman collection or `<frontend-repository>/src/components/dashboard/DeveloperApiTab.jsx` sample requests when integrating a partner application. The dashboard displays integration examples; it is not the server implementation.

## Escrow behavior to preserve

The state machine is in `src/core/transactionStateMachine.js`. Deals move through states such as pending, funded, in progress, inspection, revision, approved, completed, cancelled, and disputed. Valid transitions depend on the current state, the caller’s role, and policy. Milestones divide work and may have separate funding and status actions. Scope, submissions, evidence, audit results, dispute decisions, and wallet ledger entries all relate to the same deal.

For changes, trace the frontend call → mounted route → middleware and role checks → core/service rule → database/ledger effects → notification or worker. Never treat client-side state or payment redirects as authoritative.

## Checks and related guides

- Frontend: from the frontend repository root, `npm run lint`, `npm run build`.
- Backend test file: from the backend repository root, `node --test tests/deep_audit_dispute.test.mjs`.
- No `npm test` script is defined.
- `docs/SETUP.md` has full configuration and operations notes.
- `docs/ARCHITECTURE.md` has deeper role, escrow, evidence, dispute, and worker details.
- `lumbrr_v1_api.postman_collection.json` has example requests.


