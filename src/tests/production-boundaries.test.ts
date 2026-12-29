import { beforeAll, describe, expect, it, vi } from 'vitest';
import prisma from '../lib/prisma';
import { createSessionToken, verifySessionToken } from '../lib/session-token';
import { registrationSchema } from '../lib/validations';
import { protectFormRequest, rateLimit } from '../lib/request-security';
import { csvCell, auditQuery } from '../lib/audit-query';
import { POST as acceptInvite } from '../app/api/accept-invite/route';
import bcrypt from 'bcryptjs';

const identity = vi.hoisted(() => ({ email: 'staff@procureflow.com', auditFailure: false }));
vi.mock('@/lib/session', async () => {
  const { default: db } = await import('../lib/prisma');
  return {
    getCurrentUser: () => identity.email ? db.user.findUnique({ where: { email: identity.email } }) : null,
    getIpAddress: async () => { if (identity.auditFailure) throw new Error('Injected audit failure'); return 'test'; },
  };
});
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { approveRequest, rejectRequest, returnRequest, createRequest, updateRequestDetails, scanShipmentCheckpoint, autoRestockItem, allocateInventory } from '../app/actions';

describe('Actual server-action security and transactional boundaries', () => {
  let itemId: string;
  let staffId: string;
  let orgId: string;
  beforeAll(async () => {
    const staff = await prisma.user.findUniqueOrThrow({ where: { email: 'staff@procureflow.com' } });
    staffId = staff.id; orgId = staff.organizationId!;
    const item = await prisma.inventoryItem.create({ data: { sku: 'REAL-ACTIONS', name: 'Boundary test item', category: 'Test', stock: 0, maxStock: 100, threshold: 10, warehouse: 'Test', organizationId: orgId } });
    itemId = item.id;
  });
  const request = () => prisma.request.create({ data: { itemId, requestedById: staffId, organizationId: orgId, quantity: 10, priority: 'High' } });

  it.each(['staff@procureflow.com', 'admin@procureflow.com', 'auditor@procureflow.com'])('denies real approval/rejection/return for %s', async email => {
    identity.email = email;
    const req = await request();
    await expect(approveRequest(req.id)).rejects.toThrow('Forbidden');
    await expect(rejectRequest(req.id, 'reason')).rejects.toThrow('Forbidden');
    await expect(returnRequest(req.id, 'reason')).rejects.toThrow('Forbidden');
    expect((await prisma.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('PENDING');
  });
  it('denies unauthenticated actions', async () => {
    identity.email = '';
    await expect(approveRequest(crypto.randomUUID())).rejects.toThrow('Unauthorized');
  });
  it('approves once, does not count in-transit stock, and rejects duplicate approval', async () => {
    identity.email = 'manager@procureflow.com';
    const req = await request();
    await approveRequest(req.id);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(0);
    await expect(approveRequest(req.id)).rejects.toThrow('Duplicate');
    expect(await prisma.auditLog.count({ where: { requestId: req.id, actionType: 'APPROVAL' } })).toBe(1);
  });
  it('requires a reason, supports return/correction, and prevents editing others requests', async () => {
    identity.email = 'manager@procureflow.com';
    const req = await request();
    await expect(rejectRequest(req.id)).rejects.toThrow('reason');
    await returnRequest(req.id, 'Reduce quantity');
    await expect(approveRequest(req.id)).rejects.toThrow('pending');
    await expect(updateRequestDetails(req.id, 5, 'Low', 'corrected')).rejects.toThrow('requester');
    identity.email = 'staff@procureflow.com';
    await updateRequestDetails(req.id, 5, 'Low', 'corrected');
    expect((await prisma.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('PENDING');
  });
  it('denies cross-organization approval', async () => {
    const org = await prisma.organization.create({ data: { name: 'Other tenant boundary' } });
    const manager = await prisma.user.create({ data: { email: 'other-manager@example.test', name: 'Other manager', role: 'PROCUREMENT_MANAGER', passwordHash: 'unused', organizationId: org.id } });
    identity.email = manager.email;
    await expect(approveRequest((await request()).id)).rejects.toThrow('not found');
  });
  it('rolls back creation and approval if audit fails', async () => {
    identity.email = 'staff@procureflow.com';
    const form = new FormData(); form.set('itemId', itemId); form.set('quantity', '2'); form.set('priority', 'Low'); form.set('justification', 'Rollback test');
    const count = await prisma.request.count();
    identity.auditFailure = true;
    await expect(createRequest(form)).rejects.toThrow('Injected');
    expect(await prisma.request.count()).toBe(count);
    identity.auditFailure = false;
    const req = await request();
    identity.email = 'manager@procureflow.com'; identity.auditFailure = true;
    await expect(approveRequest(req.id)).rejects.toThrow('Injected');
    identity.auditFailure = false;
    expect((await prisma.request.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('PENDING');
  });
  it('rejects partial/fractional numbers instead of silently truncating them', async () => {
    identity.email = 'staff@procureflow.com';
    for (const quantity of ['1.5', '2junk', '']) {
      const form = new FormData(); form.set('itemId', itemId); form.set('quantity', quantity); form.set('priority', 'High');
      await expect(createRequest(form)).rejects.toThrow('Validation');
    }
  });
  it('enforces sequential scanning, receives once, and blocks capacity overflow', async () => {
    identity.email = 'manager@procureflow.com';
    const req = await request(); await approveRequest(req.id);
    identity.email = 'staff@procureflow.com';
    await expect(scanShipmentCheckpoint({ requestId: req.id, checkpointStep: 4 })).rejects.toThrow('sequence');
    for (const checkpointStep of [2, 3, 4]) await scanShipmentCheckpoint({ requestId: req.id, checkpointStep });
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(10);
    await expect(scanShipmentCheckpoint({ requestId: req.id, checkpointStep: 4 })).rejects.toThrow('delivered');
    const overflow = await request();
    identity.email = 'manager@procureflow.com'; await approveRequest(overflow.id);
    identity.email = 'staff@procureflow.com';
    for (const checkpointStep of [2, 3]) await scanShipmentCheckpoint({ requestId: overflow.id, checkpointStep });
    await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 99 } });
    await expect(scanShipmentCheckpoint({ requestId: overflow.id, checkpointStep: 4 })).rejects.toThrow('capacity');
    expect((await prisma.request.findUniqueOrThrow({ where: { id: overflow.id } })).currentCheckpoint).toBe(3);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(99);
  });
  it('blocks automated restock when stock is healthy', async () => {
    identity.email = 'staff@procureflow.com';
    await expect(autoRestockItem(itemId)).rejects.toThrow('threshold');
  });
  it('TC-TXN-01: concurrent allocations cannot overspend stock', async () => {
    identity.email = 'manager@procureflow.com';
    await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 100 } });
    const results = await Promise.allSettled([80, 50].map(quantity => allocateInventory({ itemId, quantity, idempotencyKey: crypto.randomUUID() })));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect([20, 50]).toContain((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock);
  });
  it('TC-TXN-02: valid concurrent allocations preserve final stock', async () => {
    identity.email = 'manager@procureflow.com';
    await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 100 } });
    await Promise.all([40, 30].map(quantity => allocateInventory({ itemId, quantity, idempotencyKey: crypto.randomUUID() })));
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(30);
  });
  it('TC-TXN-03 and TC-ERR-02: allocation replay and failed audit cannot double-deduct stock', async () => {
    identity.email = 'manager@procureflow.com';
    await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 100 } });
    const input = { itemId, quantity: 20, idempotencyKey: crypto.randomUUID() };
    const original = await allocateInventory(input);
    expect(await allocateInventory(input)).toEqual(original);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(80);
    identity.auditFailure = true;
    await expect(allocateInventory({ ...input, idempotencyKey: crypto.randomUUID() })).rejects.toThrow('Injected');
    identity.auditFailure = false;
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(80);
  });
  it('serializes simultaneous retries of the same allocation on PostgreSQL', async () => {
    identity.email = 'manager@procureflow.com';
    await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 100 } });
    const input = { itemId, quantity: 20, idempotencyKey: crypto.randomUUID() };
    const [first, second] = await Promise.all([allocateInventory(input), allocateInventory(input)]);
    expect(first).toEqual(second);
    expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock).toBe(80);
  });
  it('accepts an invitation once without allowing replay', async () => {
    const token = crypto.randomUUID();
    await prisma.invitation.create({ data: { email: 'invite-new@example.test', role: 'AUDITOR', organizationId: orgId, token, expiresAt: new Date(Date.now() + 60000) } });
    const base = process.env.NEXTAUTH_URL || 'http://localhost:3001';
    const post = () => acceptInvite(new Request(new URL('/api/accept-invite', base), { method: 'POST', headers: { origin: new URL(base).origin }, body: new URLSearchParams({ token, name: 'Invited auditor', password: 'invite-password-123' }) }));
    const response = await post();
    expect(new URL(response.headers.get('location')!).pathname).toBe('/dashboard');
    const member = await prisma.user.findUniqueOrThrow({ where: { email: 'invite-new@example.test' } });
    expect(member.role).toBe('AUDITOR'); expect(member.organizationId).toBe(orgId);
    expect(await prisma.invitation.count({ where: { token } })).toBe(0);
    expect((await post()).headers.get('location')).toContain('invalid_token');
  });
  it('joins an existing unassigned account only with its existing credentials', async () => {
    const password = 'existing-password-123';
    const member = await prisma.user.create({ data: { email: 'existing-unassigned@example.test', name: 'Existing user', role: 'WAREHOUSE_STAFF', passwordHash: await bcrypt.hash(password, 12) } });
    const token = crypto.randomUUID();
    await prisma.invitation.create({ data: { email: member.email, role: 'WAREHOUSE_STAFF', organizationId: orgId, token, expiresAt: new Date(Date.now() + 60000) } });
    const base = process.env.NEXTAUTH_URL || 'http://localhost:3001';
    const response = await acceptInvite(new Request(new URL('/api/accept-invite', base), { method: 'POST', headers: { origin: new URL(base).origin }, body: new URLSearchParams({ token, name: 'Existing user', password }) }));
    expect(new URL(response.headers.get('location')!).pathname).toBe('/dashboard');
    const joined = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
    expect(joined.organizationId).toBe(orgId); expect(joined.passwordHash).toBe(member.passwordHash);
  });
});

describe('Session and HTTP defenses', () => {
  it('neutralizes spreadsheet formulas and always scopes audit queries', () => {
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('safe, "quoted"')).toBe('"safe, ""quoted"""');
    expect(auditQuery('tenant', { q: 'request', action: 'APPROVAL', days: '30' }).organizationId).toBe('tenant');
  });
  it('rejects plain IDs, tampered tokens, and expired tokens', () => {
    const token = createSessionToken('user-1', 'session-1', 100000);
    expect(verifySessionToken(token, 100001)).toBe('user-1');
    expect(verifySessionToken('user-1')).toBeNull();
    expect(verifySessionToken(token + 'x', 100001)).toBeNull();
    expect(verifySessionToken(token, 100000 + 9 * 3600000)).toBeNull();
  });
  it('rejects cross-origin form submissions', () => {
    const url = 'http://localhost:3001/api/auth/login';
    const expected = new URL(process.env.NEXTAUTH_URL || url).origin;
    expect(protectFormRequest(new Request(url, { headers: { origin: 'https://attacker.test' } }))?.status).toBe(403);
    expect(protectFormRequest(new Request(url, { headers: { origin: expected } }))).toBeNull();
  });
  it('limits attempts and resets after the window across persisted counters', async () => {
    for (let i = 0; i < 10; i++) expect(await rateLimit('test-window', 1)).toBe(true);
    expect(await rateLimit('test-window', 2)).toBe(false);
    expect(await rateLimit('test-window', 1000000)).toBe(true);
  });
  it('validates registration roles, normalized email, and bcrypt password limits', () => {
    const valid = { email: ' Staff@Example.test ', password: 'a-long-password-123', name: 'Staff User', accountType: 'employee' };
    expect(registrationSchema.parse(valid).email).toBe('staff@example.test');
    expect(registrationSchema.safeParse({ ...valid, password: 'short' }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, password: '😀'.repeat(30) }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, accountType: 'superadmin' }).success).toBe(false);
  });
});
