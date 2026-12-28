# Public deployment: Vercel + Neon

## Current status
Vercel project: **procureflow-enterprise**, in the existing account. Assigned public address: **https://procureflow-enterprise-one.vercel.app**. Project settings: Next.js, Node 22, `npm ci`, `npm run vercel-build`, Singapore function region. Google client credentials were copied with explicit owner approval; new NEXTAUTH_SECRET and CRON_SECRET values were generated privately. Public registration is disabled. **No application deployment has been completed yet.** The assigned URL must not be presented as a live/verified release.

## 1. Connect the new free Neon database (account owner)
1. Open https://vercel.com/jamesraygemilga26-4809s-projects/procureflow-enterprise.
2. Go to **Storage → Create Database** / **Browse Marketplace**, then choose **Neon**.
3. Choose its **Free** plan, name the database `procureflow-production`, and choose **Singapore** if offered. Accept the provider's terms yourself. Stop if a payment or paid-plan upgrade is requested.
4. Connect this resource **only** to `procureflow-enterprise`, selecting **Production**. Do not connect the production database to Preview or Development.
5. The integration may provide DATABASE_URL and an unpooled URL under a provider-specific name such as DATABASE_URL_UNPOOLED or POSTGRES_URL_NON_POOLING. Map the direct value privately to **DIRECT_URL**; never paste connection strings into chat.

Runtime DATABASE_URL must be the pooled PostgreSQL endpoint with TLS. DIRECT_URL must be the unpooled endpoint with TLS. Suggested pooled parameters: `sslmode=require&pgbouncer=true&connection_limit=3&connect_timeout=15`; direct: `sslmode=require&connect_timeout=15`. Keep each endpoint's original credentials/database; do not construct credentials from examples.

The PostgreSQL migration is for a **fresh empty database**, not automatic conversion of old SQLite data. Once the new connection is confirmed, inspect the selected database and apply `npx prisma migrate deploy` using its direct connection. Do not reset, truncate or seed a hosted database. The Vercel build does not automatically migrate production because preview builds must never accidentally change production schema.

## 2. Configure transactional email (account owner)
Invitations and recovery need a real sender. Google OAuth credentials are **not** SMTP credentials.

### Option A: Gmail SMTP for a small academic deployment
1. On the sending Google account, enable **2-Step Verification** and create an **App Password**, if that account's policy permits it. School/work administrators may disable this capability; do not bypass their policy.
2. In Vercel → Project → Settings → Environment Variables → **Production**, enter:
   - SMTP_EMAIL: sending Gmail address
   - SMTP_PASSWORD: the generated App Password, not the normal account password
   - SMTP_HOST: `smtp.gmail.com`
   - SMTP_PORT: `465`
3. Mark the password sensitive. Do not paste it into chat or commit it.
4. Gmail sending limits and anti-abuse rules apply. This is not a bulk-email service or enterprise delivery SLA.

### Option B: Resend
Set RESEND_API_KEY and EMAIL_FROM in Production. Use a sender/domain approved by Resend. A free `vercel.app` subdomain does **not** establish ownership of an email-sending domain. Resend sandbox senders/recipient restrictions are not a general public email solution.

Only the Google transfer was authorized. No local SMTP credential has been copied and no live email has been sent during implementation.

## 3. Configure Google OAuth
In the existing Google OAuth **Web application** client, set:
- Authorized JavaScript origin: `https://procureflow-enterprise-one.vercel.app`
- Authorized redirect URI: `https://procureflow-enterprise-one.vercel.app/api/auth/callback/google`

Keep the localhost callback if still needed for development. Confirm the consent-screen publishing/test-user configuration matches the intended audience. Copied credentials do not prove that the production redirect or consent policy is configured. Google login accepts only an existing workspace member whose Google email is verified.

## 4. Required Production configuration
| Variable | Source / state |
| --- | --- |
| DATABASE_URL | New Neon pooled connection — owner setup pending |
| DIRECT_URL | Same database, direct connection — owner setup pending |
| NEXTAUTH_URL | `https://procureflow-enterprise-one.vercel.app` — configured |
| NEXTAUTH_SECRET | New private random value — configured |
| CRON_SECRET | New private random value — configured |
| ALLOW_PUBLIC_REGISTRATION | `false` — configured |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Owner-approved local values — configured; live verification pending |
| SMTP_EMAIL + SMTP_PASSWORD, or RESEND_API_KEY + EMAIL_FROM | Owner setup pending |

`npm run vercel-build` refuses missing PostgreSQL/TLS, wrong origins, weak/missing secrets, public signup or missing email configuration. Do not bypass it. `vercel.json` includes a once-daily maintenance job authenticated with CRON_SECRET; it removes expired security records, not procurement/audit history.

## 5. Initialize the real administrator
Use an empty production database. Select the owner's real Google email, real display name and organization name. Confirm these non-secret details before bootstrap. Run the checked-in `bootstrap:admin` utility with BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and BOOTSTRAP_ORGANIZATION_NAME set privately in the process environment, plus the selected database settings.

The utility refuses an existing/nonempty workspace and never modifies another account. It stores a random unusable password that is never printed; the owner signs in with verified Google OAuth or sets a password using the recovery email flow. It does not create demo staff, managers, default passwords or sample inventory. The administrator then invites real members into their assigned roles.

## 6. Deploy and verify
After the target database is confirmed/migrated, the sender is configured, and the initial administrator is selected:
1. Run the full local gate: lint, backend tests, production build, typecheck, browser suite, HTTP suite, restore drill and production dependency audit.
2. Deploy the current project with the Vercel CLI, or connect the reviewed GitHub branch to this project. No Git commit/push was made automatically.
3. Verify public HTTPS `/api/health`, unauthenticated denial, invite-only registration, Google login, logout/revocation, password recovery and actual invitation receipt.
4. Invite a manager and staff member. Perform create → return → correct → approve → receive, then allocate stock and inspect audit/CSV. Verify auditor read-only and cross-workspace denial.
5. Verify the maintenance endpoint rejects unauthenticated requests and the scheduled job succeeds.
6. Store a first encrypted backup outside the application account and verify recovery into a **separate empty database**. Agree who monitors errors, quotas and backup age.
7. Only then mark public release accepted. Local tests are not proof of hosted environment behavior.

## 7. Backups and free-tier limits
Application backup commands use a high-entropy BACKUP_KEY provided privately in the calling environment:
```powershell
npm run db:backup -- .data/backups/new-backup.pfbackup
# Restore ONLY to a separate, freshly migrated, empty target database:
$env:ALLOW_DATABASE_RESTORE = "true"
npm run db:restore -- path-to-backup.pfbackup
Remove-Item Env:ALLOW_DATABASE_RESTORE
```
Provide the chosen source/target DATABASE_URL and DIRECT_URL without displaying them. Keep BACKUP_KEY in a separate password manager/offline secret store, never alongside the backup. The archive is AES-256-GCM encrypted with a scrypt-derived key. Export uses a consistent PostgreSQL snapshot; restore is transactional, refuses nonempty targets, preserves business records and invalidates old sessions/reset links. The utility caps restore input at 256 MiB; use PostgreSQL/provider backup tools for larger datasets. `npm run test:restore` verifies an isolated real-PostgreSQL round trip, not Neon-level disaster recovery.

Neon's published Free plan (checked 7 December 2026) has a limited instant-restore history, scale-to-zero, usage/storage/transfer quotas and **no uptime SLA**. Its documentation currently describes up to six hours of history; confirm the actual marketplace resource's plan and settings. Do not assume scheduled provider backups are included for free. Vercel Hobby can also pause features after quotas are exceeded. Configure alerts and take independent encrypted backups; require a paid plan and explicit budget approval if real business continuity needs exceed those limits.

References: https://vercel.com/docs/plans/hobby and https://neon.com/docs/introduction/plans. Provider terms/quotas can change. No paid resources or plan upgrades were authorized or created.
