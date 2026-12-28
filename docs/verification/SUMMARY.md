# Verification summary: 16 December 2026

**Result: the application passes its local release gate. It is not deployed. Public launch still needs the owner steps in `../DEPLOY-VERCEL.md`.**

| Gate | Result | Evidence |
| --- | --- | --- |
| Backend tests on real PostgreSQL | 56 passed, 5 files | `tests.txt` |
| Browser tests, Chromium, production build | 33 passed | `browser-tests.json` |
| Production HTTP checks | 61 passed | `http-smoke.json` |
| Encrypted backup and restore | 11 checks passed | `restore-drill.json` |
| Production build, TypeScript, ESLint | Passed, no warnings | `build.txt` |
| Production dependency audit | 0 known vulnerabilities | `production-audit.json` |
| Full dependency audit | 20 moderate findings, development tools only | `full-audit.json` |
| Automated accessibility (axe, WCAG 2.1 AA) | No violations on the pages tested; the six main workspace pages are checked in light and dark | `accessibility/` |

## How this run was made
The run used a Linux workspace where Prisma's native engine could not be downloaded. The same Prisma version ran through its WebAssembly engine and the `pg` driver, and the migration SQL was applied directly. PostgreSQL was real. **Run `npm ci` and the gate once on the project's Windows computer or in CI before release** to confirm it with the native engine and `prisma migrate deploy`.

## Not verified
- Hosted Neon database, Google sign-in and email delivery: not configured yet.
- Map background tiles: OpenStreetMap was not reachable from the test workspace.
- Screen readers, Safari and Firefox. Automated checks do not amount to WCAG certification.
- Docker image. It is optional for the Vercel path.
