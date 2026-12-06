# Lumbrr Backend and Project Guide

Lumbrr is an escrow platform for clients, service providers, and administrators. This repository contains the Express API, MySQL schema and migrations, transaction rules, background workers, and the Postman collection. The React/Vite frontend is maintained in a separate repository.

## Start the API

Requirements: Node.js/npm and MySQL.

1. Copy `.env.example` to `.env` and set `JWT_SECRET`, `DB_HOST`, `DB_USER`, `DB_NAME`, and usually `DB_PASSWORD`.
2. Install dependencies with `npm install`.
3. Start in development with `npm run dev` or production mode with `npm start`.

The API defaults to port 4000. On startup it creates/checks the configured database and applies schema/migration changes, so use a development database locally.

## Documentation

- [Complete codebase and API guide](docs/API.md) — project overview, how to use each API route, access requirements, and partner endpoints.
- [Architecture and workflows](docs/ARCHITECTURE.md) — escrow lifecycle, roles, data flow, audits, disputes, and workers.
- [Setup and operations](docs/SETUP.md) — environment variables, integrations, commands, deployment, and troubleshooting.

The guide covers the companion frontend repository as well. Share this backend repository with the docs and share the separate frontend repository when the recipient needs to inspect the UI source. The API examples are in `lumbrr_v1_api.postman_collection.json`.

## Checks

- Run the existing audit/dispute test: `node --test tests/deep_audit_dispute.test.mjs`.
- There is no `npm test` script.

Keep secrets out of source control. Review database migrations, payment handling, and escrow-state changes carefully before deploying.
