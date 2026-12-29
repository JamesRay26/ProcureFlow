# ProcureFlow Enterprise

Procurement, inventory allocation, scan-based shipment receipt, tenant-scoped audit history and four-role access control.

**Public target:** Vercel + Neon PostgreSQL. Vercel project `procureflow-enterprise` is configured; its assigned address is `https://procureflow-enterprise-one.vercel.app`. **An assigned domain is not a deployed application.** Neon connection, transactional email, initial administrator and live acceptance checks must be completed before release. See [deployment instructions](docs/DEPLOY-VERCEL.md) and [release checklist](docs/RELEASE-CHECKLIST.md).

## Local development — Node.js 22
```powershell
Copy-Item .env.example .env # Only for a new checkout; do not overwrite your existing .env.
# Fill NEXTAUTH_SECRET with a random secret of at least 32 characters.
npm ci
npm run dev
```
Open **http://localhost:3001**. If DATABASE_URL is empty or still points to the old SQLite file, the dev runner starts a private PostgreSQL 17 instance on loopback, applies migrations, and stores its data/credentials in ignored `.data/postgres`. No Docker installation is required. This local-only database enables registration so a developer can create a workspace. If you supply a real PostgreSQL DATABASE_URL/DIRECT_URL, the runner uses it instead and does **not** automatically migrate it.

## Present the application
```powershell
npm run demo
```
This rebuilds a separate sample workspace in `.data/demo-postgres`, builds the production version and opens it on **http://localhost:3001**. The sign-in page shows buttons for the four sample accounts. Every start resets the sample data. Add `-- --skip-build` to restart faster when the code has not changed. The sample buttons never appear on a public address.

The old `prisma/dev.db` and its backup remain untouched by the PostgreSQL conversion; they are **not** imported or deployed. Old SQLite migrations are preserved under `prisma/sqlite-legacy`. The active migrations under `prisma/migrations` are PostgreSQL only. Never mark those migrations applied to the old SQLite file.

## Verification
```powershell
npm run lint
npm test
npm run build
npm run typecheck
npx playwright install chromium
npm run test:e2e
npm run smoke
npm run test:restore
npm audit --omit=dev --audit-level=moderate
```
Backend, browser, HTTP and restore tests each use a separate temporary **real PostgreSQL** database with disposable fixtures. They never seed or reset the local or hosted application database. Chromium tests exercise actual forms, role boundaries, return/correct/approve, allocation, receipt/replay, session renewal/logout and mobile navigation. Reports/screenshots are in `docs/verification`.

## Identity and operations
- Public production is invite-only (`ALLOW_PUBLIC_REGISTRATION=false`).
- Credential access tokens last 15 minutes; rotating refresh tokens expire after seven days, with hashed tokens and revocation in PostgreSQL.
- One-hour single-use password-reset links revoke prior credential and OAuth sessions.
- Google login is restricted to existing workspace members with verified Google email.
- PostgreSQL-backed atomic rate limits work across Vercel function instances.
- Daily authenticated maintenance removes expired security records; the production CRON_SECRET is private.
- Encrypted application backups and an empty-target-only restore utility are included. Read the deployment guide before use.

No production demo accounts or default passwords are created. `prisma/seed.ts` is destructive, explicitly opt-in, and blocked under NODE_ENV=production. It is used only by isolated test fixtures or an explicitly disposable development database.

## Documentation
- [Vercel + Neon setup and launch](docs/DEPLOY-VERCEL.md)
- [Template-aligned software documentation and manual](docs/SOFTWARE-DOCUMENTATION-AND-USER-MANUAL.md)
- [Documentation and user manual (Word)](<docs/ProcureFlow Software Documentation and User Manual.docx>) and [PDF](<docs/ProcureFlow Software Documentation and User Manual.pdf>)
- [Verification](docs/verification/SUMMARY.md)
- [Release gates](docs/RELEASE-CHECKLIST.md)

`../procureflow-prototype` is a separate prototype and was not changed. Optional Docker deployment now uses PostgreSQL too, but Docker is not required for the selected Vercel deployment.
