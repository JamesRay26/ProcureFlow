# Release decision

**Status: Vercel/PostgreSQL release candidate. Not yet deployed or live-accepted.**

## Implemented / locally verified
- [x] PostgreSQL schema/migrations, real PostgreSQL integration tests and explicit archive of old SQLite migrations/data.
- [x] Strict production build, TypeScript and lint checks.
- [x] Atomic inventory deductions, PostgreSQL row locks, idempotency, capacity guards and audit rollback.
- [x] Database-level append-only audit trigger and stock/quantity constraints.
- [x] 15-minute signed access tokens and seven-day rotating/hashed refresh tokens with server-side revocation.
- [x] Password recovery: one-hour, hashed, single-use links; reset invalidates prior credential and OAuth sessions.
- [x] Shared atomic PostgreSQL rate limits, bounded form payloads, origin checks and sanitized identity headers.
- [x] Invite-only production; empty-database admin bootstrap; no default production password or demo seed.
- [x] Browser workflows, automated axe checks on covered pages, keyboard/navigation checks and viewport captures under `docs/verification`.
- [x] Latest full gate, 16 December 2026: 56 backend tests, 33 browser tests, 61 HTTP checks and 11 encrypted restore checks passed. See `verification/SUMMARY.md` for the environment used.
- [ ] Repeat the gate with Prisma's native engine on Windows or in CI after `npm ci`.
- [x] Encrypted backup/empty-target restore utility and isolated PostgreSQL restore drill.
- [x] Separate Vercel project created/configured for Next.js/Node 22; Google credentials transferred with approval; application secrets generated privately.
- [x] Daily authenticated expired-security-record cleanup configured.

## Owner actions before deployment
- [ ] Decide whether a Procurement Manager may approve a request they created. The application currently allows it.
- [ ] Decide whether Warehouse Staff should see the full audit log, including IP addresses. They currently can.
- [ ] Stop tracking `prisma/dev.db` in Git (`git rm --cached prisma/dev.db`). It holds demo accounts only.
- [ ] Connect the new **free Neon database** to this Vercel project's Production environment only; accept its terms yourself.
- [ ] Confirm pooled DATABASE_URL and unpooled DIRECT_URL map to that new database and require TLS.
- [ ] Configure a real transactional sender (SMTP or Resend). Google OAuth alone does not send recovery/invitation emails.
- [ ] Add the assigned public Google redirect/origin and confirm consent/test-user policy.
- [ ] Confirm the real initial administrator email/name and organization name; run fresh-database migrations and bootstrap without demo data.

## Hosted acceptance before marking release complete
- [ ] Successful Vercel deployment at https://procureflow-enterprise-one.vercel.app (assigned domain is not proof of deployment).
- [ ] Hosted health, cookie flags, unauthorized/tenant/role boundaries and public registration disabled.
- [ ] Real Google login, email invitation delivery, one-use acceptance, password recovery and logout/session revocation.
- [ ] Real staff/manager/auditor workflow and stock/audit reconciliation.
- [ ] Maintenance job authentication and execution.
- [ ] Initial independent encrypted backup and restore into a separate empty hosted database; monitoring/backup owner assigned.
- [ ] Accept free-plan scale-to-zero, quotas, short restore window and lack of uptime SLA; obtain explicit approval before any paid upgrade.
- [ ] Manual screen-reader and broader browser/theme checks, peer/client acceptance and GitHub branch protection.

Docker is optional for the selected Vercel path; its unavailable local engine is no longer a deployment prerequisite. The SQLite source database is preserved, not silently imported. Do not expose demo users or run the destructive demo seed against a hosted database. The full development-tool audit is separate from the production dependency audit.

Full gate: `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run typecheck`, `npm run test:e2e`, `npm run smoke`, `npm run test:restore`, `npm audit --omit=dev --audit-level=moderate`.
