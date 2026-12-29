# Verification summary: 30 December 2026

**Result: the application passes its release gate and is live at https://procureflow-enterprise-one.vercel.app (commit 2930efe).**

| Gate | Result | Evidence |
| --- | --- | --- |
| Backend and component tests | 68 passed, 6 files (57 backend on real PostgreSQL, 11 component) | `tests.txt` |
| Browser tests, Chromium, production build | 33 passed | `browser-tests.json` |
| Production HTTP checks | 61 passed | `http-smoke.json` |
| Encrypted backup and restore | 11 checks passed | `restore-drill.json` |
| Lighthouse accessibility, 8 pages | 98 to 100 | `lighthouse/` |
| Production build, TypeScript, ESLint | Passed, no warnings | `build.txt` |
| Production dependency audit | 0 known vulnerabilities | `production-audit.json` |
| Full dependency audit | 20 moderate findings, development tools only | `full-audit.json` |
| Automated accessibility (axe, WCAG 2.1 AA) | No violations on the pages tested; the six main workspace pages are checked in light and dark | `accessibility/` |

## How this run was made
The run used a Linux workspace where Prisma's native engine could not be downloaded. The same Prisma version ran through its WebAssembly engine and the `pg` driver, and the migration SQL was applied directly. PostgreSQL was real. The full gate was then repeated on Windows with the native engine before commit 4f7547b on 29 December 2026. The component tests, Lighthouse, focus and header checks were run in the Linux workspace on 30 December 2026.

## Not verified
- Checked on the live site: Google sign-in, health, invite-only registration, maintenance protection, adding an item, inviting a manager by email, submitting and approving a request, recording its delivery (stock 10 to 15) and the audit log. Not yet checked there: password recovery.
- Map background tiles: OpenStreetMap was not reachable from the test workspace.
- Screen readers, Safari and Firefox. Automated checks do not amount to WCAG certification.
- Docker image. It is optional for the Vercel path.
