## Summary and requirements
- Requirement / acceptance IDs:
- Behavior changed:

## Verification
- [ ] `npm ci`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run typecheck`
- [ ] `npm run smoke`
- [ ] `npm run test:e2e`
- [ ] `npm run test:restore`
- [ ] `npm audit --omit=dev --audit-level=moderate`
- [ ] Browser, keyboard, responsive and role checks attached

## Data and security review
- [ ] Tenant, role and ownership checks reviewed
- [ ] Atomic audit and idempotency reviewed
- [ ] Migrations, backup and rollback plan reviewed
- [ ] No credentials, tokens or private data in changes/evidence
- [ ] Independent reviewer approval recorded

Deployment prerequisites / known limitations:
