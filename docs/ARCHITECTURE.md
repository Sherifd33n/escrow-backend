# Architecture and Workflows

## System overview

Lumbrr is a React single-page app backed by an Express API and MySQL. The frontend makes JSON requests and receives authenticated real-time updates; the API applies authentication, role checks, transaction policies, and database operations. Optional providers handle payments, uploads, email/SMS, KYC, push, and AI.

```text
React + Vite browser app
  -> Express routes -> core rules/services -> MySQL
  <- authenticated SSE; optional browser push
API process also runs audit and deadline workers
```

`<frontend-repository>/src/App.jsx` selects a dashboard using the authenticated user's role. Page/session state and API utilities are in `<frontend-repository>/src`; route modules are in `src/routes`, business operations in `src/services`, and state/permission/validation rules in `src/core`.

## Roles

| Role | Main view | Main responsibilities |
| --- | --- | --- |
| `client` | `pages/dashboard/ClientDashboard.jsx` | Create and fund deals, agree scope, review work, approve/revise, dispute, manage wallet and verification. |
| `provider` | `pages/dashboard/VendorDashboard.jsx` | Complete assigned work, submit deliverables, respond to revision requests, manage wallet and withdrawals. |
| `admin` | `components/dashboard/AdminPanel.jsx` | Platform oversight, user and transaction review, KYC/portfolio queues, dispute handling. |

Shared workflow components include `ScopeModal`, `ContractModal`, `SubmitDeliverableModal`, `AuditModal`, `DisputeModal`, wallet/receipt components, and KYC/settings components under `<frontend-repository>/src/components/dashboard`.

## Escrow lifecycle

The backend state machine is defined in `src/core/transactionStateMachine.js`. State movement and role/action authorization are both required; a valid transition alone does not authorize every user to perform it.

| Status | Meaning |
| --- | --- |
| `pending` | Deal created; awaiting funding. |
| `funded` | Funds received for escrow. |
| `inprogress` | Provider works to the agreed scope. |
| `inspection` | Submission awaits review. |
| `audit` | Evidence audit in progress. |
| `revision` | Client requests changes; work may resume. |
| `approved` | Work accepted; completion/release can proceed. |
| `completed` / `cancelled` | Closed states. |
| `disputed` | Escalated for resolution. |

Main transitions: `pending -> funded/cancelled`; `funded -> inprogress/disputed/approved/completed/cancelled`; `inprogress -> inspection/disputed/approved/completed`; `inspection -> audit/revision/disputed/approved/completed`; `revision -> inprogress/disputed/approved/completed`; `audit -> approved/disputed/completed`; `approved -> completed`; `disputed -> approved/completed`.

Transactions can be divided into milestones. Scope and acceptance criteria define expected work; providers submit deliverables/evidence; clients inspect, request revisions, approve, or dispute. Wallet and transaction services perform the authoritative funding, release, and refund operations. The UI is not the source of financial truth.

## Evidence, audits, and disputes

Evidence may be files or URLs. The evidence pipeline records metadata/hashes, checks input safety, and processes supported content. Archive limits and URL safety checks are configured in backend source; `STRICT_SSRF=true` enables stricter URL checks.

Audits combine deterministic checks and optional AI analysis. Audit jobs are stored, polled by a worker, and recoverable after a stale processing period. Snapshots record the data used for a review. Verdict policy can pass, request revision, or require human review; AI output does not itself authorize a transaction state change.

Disputes have their own review/resolution records alongside the transaction's `disputed` state. Admin tools and dispute services investigate and resolve them; resolution can affect escrow outcomes and notify users. Review backend service logic before changing money allocation.

## Data and operations

`src/config/schema.sql` defines core relational tables; `stage1_migration.sql` through `stage4_migration.sql` add scope/criteria, evidence processing, audit snapshots, and durable audit-job/analyzer records. `src/config/db.js` applies schema and migration checks on API startup. There is no dedicated rollback CLI; review migrations and back up before production changes.

The API process starts two recurring workers: the audit worker checks about every five seconds and periodically handles subscription lifecycle work; the deadline worker checks about every minute. They run in-process, so multi-replica deployments must account for worker concurrency.

SSE at `/api/notifications/stream` updates an open session. Web Push uses `<frontend-repository>/public/sw.js` and VAPID configuration for background delivery. Both are notification channels; transaction state remains in the API/database.

## Change path and security

For a feature change, trace the frontend call, mounted route, auth/role checks, service/core rules, schema/migrations, ledger/event effects, and notifications/jobs. Update the Postman collection or docs when an API contract changes.

Keep secrets server-side. Preserve user/admin/API-key authorization, payment webhook signatures and idempotency, ownership checks, state transitions, money calculations, upload limits, and URL safety validation. Use HTTPS and deliberate production CORS settings.

