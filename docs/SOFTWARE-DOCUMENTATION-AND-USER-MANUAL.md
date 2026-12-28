# ProcureFlow Enterprise
## Full-Stack Software Documentation and End-User Manual

Course: CS490 — Web Systems and Full Stack Engineering. Client: Genevieve Moreau, VP of Global Supply Chains. Agency: ProcureFlow project team. Updated: 16 December 2026.

This document follows the supplied Word template: Parts I–V, Chapters 1–15 and Appendices A–B. It records actual implementation and evidence rather than substituting the template's example technologies for existing code. The source attachment is unchanged.

**Release status: PostgreSQL/Vercel release candidate; not yet deployed or live-accepted.** The assigned destination is https://procureflow-enterprise-one.vercel.app. Neon connection, transactional email, initial real administrator and hosted acceptance remain owner-assisted deployment steps. See `DEPLOY-VERCEL.md` and `RELEASE-CHECKLIST.md`. Local test results are not a hosting SLA, penetration-test certification or blanket WCAG certification.

# PART I: SYSTEM OVERVIEW & AGENCY GOVERNANCE

## Chapter 1: Executive Summary & Client Vision
### 1.1 Client Problem Statement
Manual procurement caused lost requests, slow approvals and inconsistent inventory. ProcureFlow provides isolated organization workspaces with warehouse requests, manager decisions, shipment receipt, outbound stock allocation and an append-only audit history. Correctness targets are explicit: no unauthorized decisions, no cross-tenant mutations, no negative/over-capacity stock, no duplicate allocation deduction and no unaudited partial transaction. Latency below 200ms remains a target, not an established benchmark.

### 1.2 High-Level System Architecture
```text
Browser: React 18, Tailwind, theme provider, Leaflet client map
  | HTTPS, same-origin forms, HttpOnly cookies
Vercel / Next.js 15.5.29 App Router, Node.js 22
  | Edge navigation guard + authoritative server/session/role/tenant checks
  | Runtime Zod validation; API handlers and Server Actions
Prisma 5.22 singleton / interactive transactions
  | pooled DATABASE_URL for runtime; direct DIRECT_URL for migrations
Neon PostgreSQL
  | domain data, immutable audit rows, allocation keys, hashed refresh/reset tokens,
  | atomic shared rate-limit counters
External: Google OAuth; SMTP or Resend transactional email; map tiles
```
Server Components fetch scoped data without exposing database credentials to browsers. Client Components handle interaction. Server Actions implement domain mutations; HTTP endpoints support authentication, email, exports and operations. PostgreSQL replaces the earlier SQLite provider, fulfilling the original relational transaction requirement. Local/test PostgreSQL runs without Docker using private native clusters. The original SQLite file/migrations are preserved separately, not automatically converted or deployed.

### 1.3 Agency Governance & Team Roles Matrix
| Member | Primary responsibility | Handover review |
| --- | --- | --- |
| Danielle Kylle Espiritu | PM, architecture, backlog and client requirements | Scope/UAT acceptance |
| James Ray Gemilga | Frontend, design, accessibility and user interface | User manual/browser evidence |
| Jaylord Deloy | Backend, schema and transactions | Security/data integrity |
| Orlian Digap | QA, CI and deployment | Regression, release/restore evidence |
Primary assignments follow the supplied project plan. Review assignments are the proposed handover split, not fabricated signatures or completed client approval.

## Chapter 2: Requirements Engineering & Agile Traceability
### 2.1 Software Requirements Specification
| ID | Requirement | Priority / module |
| --- | --- | --- |
| FR-101 | Authenticate, rotate/revoke credential sessions and recover passwords | Must / identity |
| FR-102 | Four-role RBAC, tenant isolation and original-requester ownership | Must / all server boundaries |
| FR-103 | Validate item, quantity, priority, warehouse context and justification | Must / requests |
| FR-104 | Manager approve/reject/return and requester correction/resubmission | Must / workflow |
| FR-105 | Sequential parcel scans; physical stock increases only at final receipt | Must / logistics |
| FR-106 | Conditional outbound allocation, concurrency safety and persisted idempotency | Must / inventory |
| FR-107 | Atomic audit records protected from row update/delete; scoped export | Must / audit |
| FR-108 | Admin invitations, member roles/removal and organization settings | Must / team/settings |
| FR-109 | Low-stock automated request generation with active-replenishment checks | Should / automation |
| FR-110 | Case-insensitive search, filters and paginated records | Should / requests/audit |
| NFR-201 | Safe rollback, runtime validation and bounded input | Must / backend |
| NFR-202 | bcrypt12, secure cookies, recovery-token hashing and shared limits | Must / security |
| NFR-203 | Build/lint/type/tests/dependency verification in CI | Must / QA |
| NFR-204 | Accessible responsive interfaces targeting WCAG 2.1 AA | Must / frontend; tested scope limited |
| NFR-205 | PostgreSQL relational transactions | Must / database; implemented/tested locally |
| NFR-206 | Agreed latency and availability targets | Must agree / operations; no SLA claimed |
| NFR-207 | Backups, restore procedure and operational monitoring | Must / operations; local restore tested, hosted setup pending |
Supplier analytics, purchase orders, forecasting, real GPS/carrier integration and automated purchasing remain outside the original phase-one scope. A free-tier public deployment is not an enterprise availability commitment.

### 2.2 Executable Behavior-Driven Development Specs
`docs/acceptance.feature` defines role Scenario Outlines, correction/resubmission, receipt, concurrent allocation and rollback scenarios. Equivalent executable tests call the real Server Actions in `src/tests/production-boundaries.test.ts`; the `.feature` file is not executed by a Cucumber runner. Playwright independently executes real browser forms and checks resulting database state. Legacy simulated checks remain supplementary evidence, not the sole basis for security claims.

### 2.3 Phase Change Log & Client Iterations
The supplied plan specifies foundations, RBAC, procurement, transaction integrity, QA and handover. The pre-review commit was `7f94c36` (logistics/scanner presentation dataset). The first hardening pass restored build checks, signed sessions, ownership guards and valid stock accounting. The public-deployment pass moved the active schema to PostgreSQL, added rotating/revocable sessions and recovery, distributed rate limits, database audit/stock guards, mobile navigation, browser/axe tests, encrypted backup/restore and Vercel configuration. The owner selected Vercel + Neon and authorized transfer of Google OAuth settings only. No formal midterm feedback, instructor approval or client release signature was supplied.

# PART II: TECHNICAL ARCHITECTURE & DESIGN SPECIFICATIONS

## Chapter 3: Frontend Architecture & UI/UX Standards
### 3.1 Design System Tokens & Styling Standards
`src/app/globals.css` defines blue theme channels consumed by `tailwind.config.ts`: primary #2563EB, darker #1D4ED8 and light #EFF6FF. Common surfaces are #FFFFFF, slate-50 #F8FAFC and slate-900 #0F172A; status treatments use red, amber, emerald and purple. Emerald and rose accent variants are available. Tailwind uses its 4px spacing scale and utility typography. The configured sans stack names Plus Jakarta Sans with a system fallback; do not assume a named web font was downloaded without browser evidence.
```ts
colors: { blue: { 600: 'rgb(var(--theme-600) / <alpha-value>)' } }
```
Reduced-motion preferences shorten animations/transitions. A contrast failure in the active-role label was detected and corrected during browser testing.

### 3.2 Component Hierarchy & Layout Boundaries
```text
app/layout.tsx -> providers.tsx
app/page.tsx -> _components/AuthPortal.tsx (runtime Google/signup flags)
app/auth/{forgot-password,reset-password,session-refresh,accept-invite}
app/dashboard/layout.tsx -> DashboardShell, SidebarNav, TopHeaderNav
  inventory -> InventoryClient, AllocateStockForm
  requests -> server query/filter/page; new client form; details/edit/map
  approvals -> server role guard + ApprovalsClient
  tracking -> TrackingClient + browser-only Leaflet imports
  audit-log -> server query/filter/page + protected CSV endpoint
  team/settings -> admin guards, invitations and member controls
  error.tsx -> recovery boundary (menu links show loading status)
```
Leaflet is behind a Client Component dynamic wrapper with SSR disabled, avoiding browser globals on the server. Mobile navigation uses a native modal dialog with Escape/focus behavior. The sidebar remains visible on desktop; tables have internal horizontal scrolling instead of clipping the whole page.

### 3.3 Client State Management Architecture
React state, memoization, effects and transitions manage local form/menu/filter/scanner state. NextAuth and next-themes providers supply session/theme context. The database is authoritative. Mutations revalidate server paths; allocation refreshes the router. Successful request submission navigates away from the form after persistence, avoiding stale mobile-prefetch state. Allocation retains its operation key when retrying an uncertain failure. Notification mark/read/clear state is local UI state, not a persistent notification inbox. Route preview does not change saved shipment history.

### 3.4 WCAG 2.1 AA Accessibility Standards
Implemented controls include visible focus outlines, associated labels on reviewed forms, accessible search/filter names, keyboard-operable request item choices, quantity-button labels, semantic table headers/caption, live operation feedback, reduced-motion support and a native mobile navigation dialog. Axe checks cover login, recovery, new request and audit screens at 1440/768/375px. They run in Chromium with reduced motion and record passes, violations and incomplete results. This does not certify every theme, browser, dynamic state or screen reader. NVDA/VoiceOver and broader manual checks remain acceptance tasks.

## Chapter 4: Backend Architecture & API Contracts
### 4.1 RESTful API Route Handlers
| Endpoint | Verb | Purpose / access |
| --- | --- | --- |
| /api/auth/login | POST form | Same-origin credential verification and session creation |
| /api/auth/register | POST form | Registration; disabled in public production |
| /api/register-company | POST form | Legacy registration alias, same restrictions |
| /api/auth/logout | POST | Revoke credential session; clear credential/OAuth cookies |
| /api/auth/refresh | POST | Rotate an eligible refresh token and issue access cookie |
| /api/auth/forgot-password | POST form | Generic recovery response; shared limits; transactional email |
| /api/auth/reset-password | POST form | Consume reset link once; update hash and revoke sessions |
| /api/auth/[...nextauth] | GET/POST | Google OAuth protocol and verified existing-member policy |
| /api/invite-user | POST form | ADMIN-only workspace invitation |
| /api/accept-invite | POST form | Consume invitation; create/join account with credentials |
| /api/inventory | GET | Authenticated current-workspace inventory |
| /api/audit-log/export | GET | Workspace-scoped filtered CSV, newest 5,000 maximum |
| /api/health | GET | Database readiness without sensitive metadata |
| /api/internal/maintenance | GET | Daily expired-security cleanup; private Bearer CRON_SECRET required |
Domain mutations use exported functions in `src/app/actions.ts`, not invented REST endpoints. Allocation idempotency is unique per organization and UUID operation key. Approved/returned/rejected status predicates prevent stale decisions. Expected scanner/allocation errors are returned as safe result data so Next.js production exception masking cannot create false success or leak SQL details.

### 4.2 Runtime Validation Boundaries
Zod validates UUIDs, integer positive quantities, supported priorities/roles, normalized email, bounded names/notes and required justification. Inventory stock and thresholds cannot exceed capacity. New passwords need 12–72 characters and <=72 UTF-8 bytes, preventing bcrypt truncation. Numeric forms use Number rather than silently truncating `2junk`/fractions with parseInt. Custom auth form reading enforces a 16 KiB streamed-body cap even when Content-Length is absent. Only validated fields reach reviewed CRUD operations.

### 4.3 HTTP Status Code Mapping
200 indicates page/JSON/CSV success; 303 supports post-redirect-get forms; 307 may redirect navigation/renewal; 400 rejects invalid/replayed recovery input; 401 denies unauthenticated access; 403 rejects role/origin/production signup; 409 denotes refresh already in progress or membership conflict; 413 rejects declared oversized forms; 429 denotes rate limits; 500 denotes internal failure; 503 denotes missing mail/health services. Streamed Next.js redirects may start with 200. JSON generally uses `{error, code?}` or `{message}`; legacy handlers are not a completely uniform REST error envelope. Server Action result unions use `{ok,data}` / `{ok:false,error}` for reviewed scanner/allocation UI calls.

## Chapter 5: Database Architecture & ORM Modeling
### 5.1 ERD & Normalization
```text
Organization 1--N User (membership nullable)
Organization 1--N Invitation / InventoryItem / Request / AuditLog / ShipmentScan
InventoryItem 1--N Request / InventoryAllocation
User 1--N Request / AuditLog / ShipmentScan / InventoryAllocation
Request 1--N ShipmentScan
User 1--N CredentialSession / PasswordResetToken
RateLimitBucket: independent hashed counter key + count + expiry
```
UUID primary keys identify records. Email and organization names are unique; SKU uniqueness is organization-scoped. Allocation keys are tenant-unique. Foreign-key/tenant/status/stock indexes support scoped queries. Warehouse, category, role and status remain text attributes rather than normalized lookup entities or PostgreSQL ENUMs; do not claim a separate warehouse catalog that is absent from the schema. Audit requestId remains evidence text rather than a Prisma relation.

### 5.2 Prisma Schema Specification
The active `prisma/schema.prisma` and PostgreSQL SQL migrations are authoritative; the complete schema is appended to the Word export. New identity models store refresh/reset **hashes**, revocation/expiry and OAuth authVersion. Required relations restrict deletion; nullable membership can be cleared without removing history. Request deletion cascades scans at schema level, but no application request/audit deletion endpoint is exposed. SQL CHECK constraints enforce stock/capacity, positive quantities and valid checkpoints. A database trigger rejects AuditLog UPDATE/DELETE. Database owners can still alter triggers/schema; this is not an external tamper-proof ledger.

### 5.3 Database Resiliency & Singleton Pattern
`src/lib/prisma.ts` uses a development global singleton to avoid HMR client duplication. Serverless runtime uses Neon's pooled URL; migration commands use DIRECT_URL. Allocation locks the inventory row and conditionally decrements available stock. Automation locks before checking active replenishment. Receipt guards the previous checkpoint and available capacity. Mutations and audit inserts commit in one transaction. PostgreSQL concurrent 80/50 and 40/30 allocations, simultaneous same-key retries and injected rollback are exercised against a real isolated server. Old SQLite migrations are archived and cannot be applied to PostgreSQL.

## Chapter 6: Web Security & Identity Infrastructure
### 6.1 Dual-Token Authentication & Cookie Security
Credential access cookies carry HMAC-SHA256-signed user/session/expiry claims for 15 minutes. Opaque 32-byte refresh tokens rotate on renewal and have seven-day absolute server expiry; only SHA-256 hashes are stored. Every protected operation checks current session revocation and database membership/role. A short previous-token grace response handles concurrent tabs without issuing new credentials to a replayed token. The navigation guard sends expired-access browsers to same-origin POST renewal; API callers receive unauthorized and must reauthenticate/renew.

Cookies are root-scoped, HttpOnly, Secure in production and SameSite=Lax for OAuth/navigation compatibility. Custom mutation endpoints additionally enforce exact Origin. Credentials never use localStorage. Logout revokes the database session, so copied old access/refresh cookies no longer authorize. Password reset revokes all credential sessions, removes reset links and increments authVersion to reject earlier Google sessions. Google OAuth itself remains managed by NextAuth, not the custom credential refresh protocol.

### 6.2 Hashing, Recovery & Rate Limiting
New credentials use bcrypt cost 12 and CSPRNG salts. Existing known demo passwords are test fixtures only. Recovery tokens are random, hashed, one-hour and single-use. Recovery responses do not disclose account existence; failed mail does not publish a valid token. PostgreSQL atomic fixed-window counters apply per account and, on Vercel's trusted IP headers, per source. They work across function instances. This is a deliberately shared-database limiter, **not** the template's Redis sliding-window example or a claim of Redis/edge-WAF configuration. Provider DDoS defenses, quotas and monitoring are separate controls.

### 6.3 Middleware & Header Spoofing
`src/middleware.ts` verifies access expiry/signature with Web Crypto for dashboard navigation, routes renewal and strips client identity headers. Authoritative database/session/tenant checks remain in layouts, handlers and actions; middleware is not the sole authorization boundary. Google sessions are verified by NextAuth and the current member policy. `x-user-id`, `session_org` and unverified identity headers never determine a user's authority. Stable NEXTAUTH_URL is used for public-origin checks, mail links and auth redirects.

### 6.4 OWASP Mitigation Matrix
| Risk | Implemented control | Remaining scope |
| --- | --- | --- |
| Broken access control | Tenant/role/ownership predicates; live session lookup | Independent penetration test and hosted checks |
| Cryptographic failures | bcrypt12; HTTPS cookies; hashed refresh/reset tokens; encrypted backups | Account secret storage/rotation ownership |
| Injection | Prisma parameterization; bounded Zod input; CSV formula neutralization | No raw user-controlled SQL concatenation |
| XSS | React escaping, plain-text transactional mail, CSP | CSP permits Next.js inline scripts/styles; no DOMPurify/rich HTML feature is claimed |
| CSRF | Exact-origin custom POST checks; SameSite; NextAuth protocol controls | Hosted ingress/OAuth acceptance |
| Misconfiguration | Production environment gate; invite-only; security headers; isolated deployment project | Provider/dashboard configuration pending |
| Vulnerable components | Patched framework/mailer/PostCSS; production audit | Development-tool findings tracked separately |
| Integrity | Transactions, row locks, SQL stock checks, idempotency, immutable audit trigger | Owner-level DB access is privileged |
Security headers include nosniff, DENY framing, referrer/permissions policies, HSTS and a production CSP. No universal OWASP/WCAG certification is asserted.

# PART III: DEVOPS & LOCAL ENVIRONMENT SETUP

## Chapter 7: Local Environment Setup & Configuration
### 7.1 Local Runtime & PostgreSQL
Use Node 22 and npm. For a new checkout, copy `.env.example` to `.env` without overwriting existing values; generate NEXTAUTH_SECRET; run `npm ci` and `npm run dev`. Open http://localhost:3001. When DATABASE_URL is blank or legacy SQLite, the dev runner starts private loopback PostgreSQL under ignored `.data/postgres`, migrates that local cluster and enables local registration. Supplied external PostgreSQL URLs are used without automatic migration. Existing `prisma/dev.db` is preserved; no old stock/history is silently imported. Docker is optional and not needed for Vercel.

### 7.2 Key Management & Environment Variables
| Variable | Purpose |
| --- | --- |
| DATABASE_URL / DIRECT_URL | Pooled runtime / direct migration PostgreSQL endpoints, TLS on Neon |
| NEXTAUTH_URL | Exact public HTTPS origin; localhost only for development/tests |
| NEXTAUTH_SECRET / CRON_SECRET | Independent random 32+ character signing/maintenance secrets |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Optional existing-member OAuth; both or neither |
| SMTP_HOST / SMTP_PORT / SMTP_EMAIL / SMTP_PASSWORD | SMTP sender; Gmail app password supported when policy permits |
| RESEND_API_KEY / EMAIL_FROM | Alternative transactional sender with approved domain/address |
| ALLOW_PUBLIC_REGISTRATION | false publicly; local-only registration for private development |
| BACKUP_KEY / ALLOW_DATABASE_RESTORE | Private backup key and explicit empty-target restore opt-in |
| BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_NAME / BOOTSTRAP_ORGANIZATION_NAME | One-time real administrator selection for a fresh production DB |
| ALLOW_DEMO_RESET | Destructive disposable-development/test opt-in only |
The checked-in example contains no real values. Local env files, Vercel link files, private local PostgreSQL, SQLite files and backups are excluded from deployment. Do not paste secrets into chat or expose them in CLI arguments/logs. The owner approved Google credential transfer only; SMTP has not been copied. Production configuration checks refuse missing database/TLS, secrets/origin, enabled public signup or missing transactional email.

## Chapter 8: Git Workflow Hygiene & Code Review Protocol
### 8.1 Branching & Protection
Use short-lived feature/fix/docs branches and reviewed PRs. Require green CI, one independent approval, resolved discussions and protected main with no force pushes. These are operational policies; local YAML does not prove hosted GitHub protection is enabled. This work did not automatically commit/push changes or alter other Vercel projects.

### 8.2 PR Review & Sign-offs
The PR template covers requirements, behavior, verification, tenant/role/ownership, atomic audit/idempotency, migrations/backups and absence of secrets. CI installs deterministically, runs tests/lint/audit/build/typecheck, installs Chromium, exercises browser/HTTP workflows and performs the encrypted restore drill. Peer/client/instructor signatures remain human acceptance, not generated evidence.

# PART IV: TESTING & QUALITY ASSURANCE STRATEGY

## Chapter 9: Unit & Integration Testing Architecture
### 9.1 Component/Interaction Testing
Vitest covers server actions, schema/security helpers and identity lifecycle. Playwright executes actual Chromium forms, navigation, role pages, CSV downloads, session expiry/renewal/logout, manager decisions, physical stock allocation and scanner replay. Axe analyzes covered rendered pages. React Testing Library/custom-hook isolation is not installed, and no such coverage is claimed.

### 9.2 Route Handler & Schema Boundary Testing
Production HTTP checks start a built server against an isolated PostgreSQL database. They cover four-role login/pages, forged raw-ID rejection, bad origin, invalid credentials, secure cookie flags, team guards, CSV, registration policy test setup, logout, headers and unavailable email behavior. Identity tests exercise real reset/refresh handlers with a mocked mail transport, checking replay, expiry, password changes, session revocation, generic recovery responses, streamed payload bounds and shared counter concurrency. No test sends real email or authenticates a live Google user.

### 9.3 Database & Query Isolation
Each backend/browser/HTTP/restore command creates its own temporary native PostgreSQL cluster with loopback binding and random private credentials, migrates it, explicitly seeds disposable fixtures and cleans it up. They never reset `.env`/hosted data. Actual actions execute against PostgreSQL; only identity/IP/cache or mail boundaries are mocked where isolation is appropriate. SQL audit immutability is tested with real rejected UPDATE/DELETE, not just a local throw. The encrypted restore drill verifies complete business-record equality, bad-key rejection, nonempty-target refusal and the restored audit trigger.

## Chapter 10: BDD & Acceptance Testing
### 10.1 Acceptance Scenarios
The declarative feature specifications map to Vitest and Playwright rather than a Cucumber runner. Exact pass counts/timestamps are in `docs/verification/SUMMARY.md`, backend logs, HTTP/browser JSON and restore JSON. A passing local suite does not establish successful Neon provisioning, SMTP delivery or Google consent/callback configuration.

### 10.2 SRS Traceability Matrix
| Requirement / supplied cases | Evidence | Acceptance scope |
| --- | --- | --- |
| FR-101 identity/recovery | identity-lifecycle tests; browser renewal/revocation; HTTP flags | Local pass; live Google/mail pending |
| FR-102 TC-RBAC-01..04 | Real denied actions, tenant test, four-role browser/HTTP pages | Covered paths pass |
| FR-103 TC-RW-01/02, TC-ERR-01 | Runtime fields, creation rollback, real form submission | Covered paths pass |
| FR-104 TC-RW-03..05 | Browser create/return/correct/approve; actual ownership and status tests | Covered paths pass |
| FR-105 receipt | Sequential receipt/capacity tests; browser scan and duplicate rejection | Covered paths pass |
| FR-106 TC-TXN-01..03, TC-ERR-02 | Concurrent real deductions, same-key replay, row locks and rollback | PostgreSQL tests pass |
| FR-107 TC-AUD-01..03 | Atomic action writes; database immutability; CSV browser download | Covered paths pass |
| FR-108 invitations/admin | One-use/existing-account handler tests, HTTP admin guards | Hosted delivery and real onboarding pending |
| FR-109/110 automation/search | Threshold guard, row-locked checks, case-insensitive browser filters | Covered scope; not exhaustive load testing |
| NFR-201/202/203/205 | Bounds/security/transaction/build/CI/PostgreSQL tests | Local evidence; hosted setup pending |
| NFR-204 | Axe reports and viewport/keyboard checks | Automated covered pages only |
| NFR-206/207 | Encrypted restore drill and operating runbook | No latency/SLA or provider-level recovery certification |

## Chapter 11: Accessibility & Security Audits
### 11.1 Accessibility Evidence
Covered axe reports are in `docs/verification/accessibility`; real screenshots are in `docs/verification/screenshots`. Chromium viewport checks include 1440, 768 and 375 pixels, a mobile modal opened/closed by Escape, labeled new-request controls and keyboard focus. Tests wait for real page headings before screenshots rather than capturing loading skeletons. Manual screen readers, complete dark/accent theme contrast and cross-browser coverage remain pending. Axe incomplete findings require human review; zero reported violations on covered pages is not a full conformance certificate.

### 11.2 Security Boundary Evidence
Tests reject forged plain-ID cookies, tampered/expired tokens, bad origins, cross-workspace decisions, non-manager approval, editing another request, refresh/reset replay and copied credentials after logout. Real SQL constraints/triggers and concurrent deductions protect data integrity. Vercel public variables and provider accounts are distinct from code controls; live origin/TLS/OAuth/mail/maintenance checks are mandatory after deployment.

## Chapter 12: Pre-Merge & Release Verification
### 12.1 Quality Gate
Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run typecheck`, `npm run test:e2e`, `npm run smoke`, `npm run test:restore` and `npm audit --omit=dev --audit-level=moderate`. Chromium installation may be needed once. Review the full dev-tool audit separately. Inspect browser/server errors, migrations, safe input, secrets, tenant ownership and backups, then obtain independent review. Only deploy after the required provider settings exist; never bypass the Vercel build configuration gate.

# PART V: END-USER MANUAL & OPERATING GUIDE

## Chapter 13: User Onboarding & Identity Management
### 13.1 Registration, Login & Recovery
Public production is invite-only. The real initial administrator is bootstrapped on an empty database using a verified email and a private random, unprinted password; the owner logs in with Google or uses recovery. No public seed/default administrator password exists. The local development portal can offer registration for a private local workspace.

For invited members: open the emailed unexpired link, check workspace/email/role, enter your name and password, and submit. An invitation expires after seven days and is consumed once. An existing unassigned account must use its existing password; an account already belonging to another workspace is not silently moved or overwritten.

Use email/password or configured Google sign-in. Google must match an existing verified workspace member. Click **Forgot password?**, enter the email and follow the one-hour link from your inbox. Choose matching passwords of 12–72 characters (<=72 UTF-8 bytes). Successful reset invalidates old sessions and links. The generic recovery response protects account privacy; missing email delivery may require administrator/operator assistance. Credential sessions renew after 15-minute access expiry and expire absolutely after seven days. Sign Out revokes the credential session and clears this browser's cookies.

### 13.2 Role Operating Guide
| Capability | Staff | Manager | Auditor | Admin |
| --- | --- | --- | --- | --- |
| View current workspace inventory/requests/tracking/audit | Yes | Yes | Yes | Yes |
| Create inventory/restocking requests | Yes | Yes | No | Yes |
| Edit pending/returned request | Original requester only | Original requester only | No | Original requester only |
| Approve/reject/return | No | Yes | No | No |
| Allocate available stock | No | Yes | No | No |
| Scan approved shipments | Yes | Yes | No | Yes |
| Invite/manage members and workspace name | No | No | No | Yes |
| Local appearance preferences | Yes | Yes | Yes | Yes |
Administrator is not an automatic procurement approver. Administrators cannot remove themselves/change their own role through these controls. Hidden buttons are not the only protection: server checks enforce the same rules. Removal/role changes take effect through current database membership on subsequent operations.

## Chapter 14: Core Feature Walkthroughs & User Journeys
### 14.1 Task Execution Guides
**Inventory creation:** Inventory → Add item. Supply name, tenant-unique SKU, category, warehouse, stock, maximum and threshold. Stock/threshold cannot exceed maximum; auditors cannot submit.

**Restocking:** Requests → New Request. Search/select a real item, enter integer quantity >=1, choose priority and supply justification. Warehouse context comes from the item. Submit; a PENDING request and creation audit commit together, and the form navigates to the request list.

**Manager decision:** Approval Queue → select PENDING request. Approve starts an incoming shipment without changing physical stock. Reject requires a reason. Return requires instructions. The same pending state cannot be decided twice. Approved/rejected records are locked against editing.

**Correction:** As the original requester, open the returned request, read notes, edit quantity/priority/justification and Save & Resubmit. It returns to PENDING and retains a resubmission event in audit history. Other users cannot edit it.

**Receipt:** Tracking → choose the next station; scan its matching tracking code, request ID or SKU. Checkpoints progress 1 → 2 → 3 → 4. Final receipt marks DELIVERED and adds stock exactly once, only within maximum capacity. Repeated/skipped scans fail safely. Resolve capacity before retrying a blocked delivery. Map preview is not live GPS and does not rewind saved history. A scanner error must not display saved success.

**Outbound allocation:** Managers open Inventory → Allocate available stock, select item and integer quantity, then submit. Insufficient stock is rejected. A persisted operation key prevents duplicate deduction on retry; unchanged uncertain requests reuse the same key. A completed new submission is a new allocation. There is no allocation reversal UI; mistaken physical issues require an approved reconciliation process.

**Automation:** Items at/below reorder threshold may create a restocking request for maximum minus current stock. Active pending/returned/in-transit replenishment is checked under a row lock. Batch automation skips items with active requests. This creates approval work, not automatic supplier purchasing.

**Search/export:** Header search submits request queries. Requests supports case-insensitive item/requester/ID search, status and 20-row pages. Audit supports keyword/actor/action/date windows and 25-row pages. Audit export downloads the newest matching 5,000 events at most; inventory export uses the filtered item list. CSV cells are quoted and formula-leading text neutralized. Treat exports as sensitive operational records.

**Administration:** Manage Team sends invitations through the configured sender. Settings changes organization name, member roles/removal and local appearance. Confirm workspace/member before changes. A new role is effective server-side on subsequent operations.

**Edit an item or correct a stock count (Procurement Manager or Administrator)**
1. Open **Inventory** and select the item name.
2. Change the details. The SKU is permanent. Enter a unit cost so that requests show an estimated cost.
3. If you change **Stock on hand**, enter a reason. The old count, new count and reason go into the audit trail.
4. Select **Save changes**. If stock moved while the page was open, reload and try again.

**Review a request's history (all roles)**
Open the request. **History** lists its creation, decisions, corrections and shipment scans, with the person and Philippine time for each.

### 14.2 Feedback & Validation
PENDING needs a manager; RETURNED requires correction; REJECTED is a final decision; APPROVED means incoming stock; DELIVERED means receipt committed. Required fields/ranges prevent invalid submissions. Disabled/loading controls discourage duplicates but do not replace server guards. Expected scanner/allocation failures return useful safe messages; unexpected persistence errors do not expose SQL details. No displayed success should precede a committed mutation. Local notification dismissal is not a permanent database inbox action.

## Chapter 15: Troubleshooting & Maintenance
### 15.1 FAQ
**Why can Admin not approve?** Procurement decisions require the Manager role: deliberate separation of duties.

**Why is approved stock unavailable?** The shipment is not received; only final receipt increases physical stock.

**Why can I not edit this request?** Only its requester can edit PENDING/RETURNED requests. Finalized records are locked.

**Why did my scan fail?** Confirm parcel, next checkpoint, approval state and capacity. Delivered/replayed/skipped scans cannot commit.

**Why can I not register publicly?** Production is invite-only. Ask an administrator for an invitation.

**Why is no recovery email arriving?** Check spam and address. The generic response does not confirm account existence. Operator checks sender configuration/delivery logs; never send passwords/tokens to support.

**Why did renewal fail?** Seven-day expiry, revocation or a connection failure may require sign-in again. Do not copy cookies between devices.

**Supported browsers?** Target current Chrome, Edge, Firefox and Safari with cookies/JavaScript enabled. Automated evidence currently covers Chromium; broader manual browser acceptance is pending.

### 15.2 Diagnostics Table
| Message / condition | Meaning | Action |
| --- | --- | --- |
| Invalid credentials | Email/password mismatch | Retry carefully or request recovery |
| Registration disabled | Invite-only production | Request an admin invitation |
| Unauthorized / forbidden | Missing session, role, membership, ownership or wrong origin | Sign in at the assigned origin with the correct role |
| Expired/consumed invite/reset link | Token no longer valid | Request a fresh link |
| Refresh in progress | Another tab rotated the token | Client retries briefly; reload/sign in if needed |
| Only pending / duplicate decision | State already changed | Refresh and inspect audit history |
| Insufficient stock | Requested issue exceeds available units | Reduce allocation or restock/receive first |
| Receiving exceeds capacity | Receipt would overfill capacity | Reconcile capacity/physical stock before retry |
| Too many attempts | Shared security window exhausted | Wait approximately 15 minutes; operator checks abuse |
| Mail unavailable / health unavailable | Provider or database configuration/service problem | Contact operator; do not assume partial success |
| Unexpected save failure | Persistence failed safely | Refresh/retry appropriately; report time and record ID, not tokens/secrets |

### 15.3 Maintenance & Recovery
Apply reviewed PostgreSQL migrations through DIRECT_URL using `npx prisma migrate deploy`. Do not run migrate reset, a destructive db push or demo seed on hosted data. Back up before releases. Runtime DATABASE_URL uses pooling and small connection limits. Daily private maintenance removes expired session/reset/invitation/rate-limit data but never deletes audit history.

The encrypted application backup uses a repeatable-read snapshot, scrypt-derived AES-256-GCM encryption and a separately stored BACKUP_KEY. Restore requires explicit opt-in and a freshly migrated **empty separate target**; it refuses existing records, restores business data atomically, increments OAuth versions and invalidates old credential/reset tokens. See `DEPLOY-VERCEL.md` for commands/size limits. The isolated restore drill verifies application data and guards, not provider-level disaster recovery.

Provider setup must include a backup owner, independent/off-account storage, error/quota monitoring and hosted recovery practice. Neon's Free plan has limited instant-restore history and no uptime SLA; free Vercel/Neon services may pause at quota limits. Agree RPO/RTO rather than inventing them. Do not upgrade to paid plans without approval. Existing older SQLite balances are not imported automatically: earlier builds counted approval as stock, so any future import requires explicit reconciliation before receipt.

# APPENDICES

## Appendix A: Interface Catalog & Screenshots
### A.1 Core Screens
The browser suite captures real login, inventory role views, new-request and scanner-feedback screens; audit views are captured at 1440, 768 and 375 pixels. Originals are in `docs/verification/screenshots`; the Word export includes the image catalog. All captures use disposable fixture accounts, not production customers. Captures do not include invitation/reset/session secrets.

### A.2 Dynamic States
Covered browser behavior includes required fields, returned correction, successful allocation, scanner duplicate rejection, missing recovery mail, disabled unauthorized controls, CSV download and session renewal/revocation. Additional modal/theme/settings/server-failure captures can be added during hosted UAT. No absent image or screen-reader score is fabricated.

### A.3 Responsive Matrix
| Width | Evidence | Scope |
| --- | --- | --- |
| 1440px | Real audit PNG + axe JSON | Desktop content and navigation |
| 768px | Real audit PNG + axe JSON | Tablet layout/internal table scrolling |
| 375px | Real audit PNG + axe JSON; actual requester flow | Mobile modal navigation, controls and form submission |
These are covered routes/states, not proof that every page/theme/browser is fully conformant.

## Appendix B: Site Information & Metadata
### B.1 Environment Metadata
Local: http://localhost:3001. Target: https://procureflow-enterprise-one.vercel.app. The Vercel project exists/configuration is stored; successful public deployment and live acceptance are still pending. Node 22/Next.js run in Vercel's Singapore region; Neon must be connected separately. Docker remains an optional unverified alternative and is not a blocker for this chosen platform.

### B.2 Technology Catalog
Exact resolved direct package versions are appended from package-lock.json to the Word export. Principal technologies: Next.js 15.5.29, React 18, Prisma 5.22, PostgreSQL, Tailwind 3, NextAuth 4, Zod 4, bcryptjs 3, nodemailer 10.6.4, Leaflet, Vitest, Playwright and axe. Native embedded PostgreSQL is development/test tooling only, not the hosted database. Production and full-development audit reports are separate; rescan before every release.

### B.3 Agency Directory & Sign-off
Agency: Danielle Kylle Espiritu, James Ray Gemilga, Jaylord Deloy and Orlian Digap. Client: Genevieve Moreau. Repository remote: https://github.com/JamesRay26/ProcureFlow.git. Real deployment administrator email/organization are awaiting owner confirmation; do not substitute fixture identities. PM/client/peer/instructor sign-offs and hosted operational acceptance remain pending, not filled with invented names/dates.

## Source Appendices (Word Export)
Run `python scripts/export_documentation.py` to regenerate the styled DOCX without changing the supplied original template. It appends the complete schema, environment example, token/singleton implementations, package catalog, acceptance specs, release/deployment guide and actual screenshot catalog. No secret values are read into the manual.
