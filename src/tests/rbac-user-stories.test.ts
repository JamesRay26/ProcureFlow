import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import prisma from '../lib/prisma';

/**
 * The 17 acceptance cases from RBAC.docx / test_cases.xlsx, run against the real
 * server actions and a real PostgreSQL database. Only the sign-in cookie and the
 * client IP are substituted, so each case exercises the code users actually run.
 */
const context = vi.hoisted(() => ({ email: '', failure: false }));
vi.mock('@/lib/session', async () => {
  const { default: db } = await import('../lib/prisma');
  return {
    getCurrentUser: () => db.user.findUnique({ where: { email: context.email } }),
    // Runs inside each transaction, after the first write: a realistic mid-transaction failure.
    getIpAddress: async () => { if (context.failure) throw new Error('connection to database lost at 10.0.0.5'); return '203.0.113.7'; },
  };
});
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import {
  allocateInventoryForClient, autoRestockItemForClient, createInventoryItemForClient, createRequestForClient, decideRequestForClient,
  scanShipmentCheckpointForClient, updateInventoryItemForClient, updateRequestDetailsForClient,
} from '../app/actions';

const as = (role: 'admin' | 'manager' | 'staff' | 'auditor') => { context.email = `${role}@procureflow.com`; };
const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };
const failed = (result: { ok: boolean; error?: string }) => { expect(result.ok).toBe(false); return result.error ?? ''; };

describe('Acceptance cases (RBAC.docx)', () => {
  let orgId: string; let itemId: string; let staffId: string; let managerId: string;
  const pending = (quantity = 10) => prisma.request.create({ data: { quantity, priority: 'Medium', justification: 'Acceptance case', itemId, requestedById: staffId, organizationId: orgId } });
  const find = (id: string) => prisma.request.findUniqueOrThrow({ where: { id } });
  const stock = async () => (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } })).stock;
  const logs = (requestId: string, actionType: string) => prisma.auditLog.findMany({ where: { requestId, actionType }, orderBy: { createdAt: 'desc' } });
  const fields = (over: Record<string, string> = {}) => form({ itemId, quantity: '50', priority: 'High', justification: 'Current stock is below reorder level.', ...over });

  beforeAll(async () => {
    const staff = await prisma.user.findUniqueOrThrow({ where: { email: 'staff@procureflow.com' } });
    staffId = staff.id; orgId = staff.organizationId!;
    managerId = (await prisma.user.findUniqueOrThrow({ where: { email: 'manager@procureflow.com' } })).id;
    itemId = (await prisma.inventoryItem.create({ data: { sku: `ACC-${Date.now()}`, name: 'Acceptance item', category: 'Test', stock: 100, maxStock: 500, threshold: 20, warehouse: 'Acceptance warehouse', organizationId: orgId } })).id;
  });
  beforeEach(async () => { context.failure = false; await prisma.inventoryItem.update({ where: { id: itemId }, data: { stock: 100 } }); });

  it('TC-RBAC-01: warehouse staff cannot approve or reject', async () => {
    const request = await pending(); as('staff');
    for (const decision of ['approve', 'reject', 'return'] as const) expect(failed(await decideRequestForClient(decision, request.id, 'reason'))).toMatch(/Warehouse Staff/);
    expect((await find(request.id)).status).toBe('PENDING');
  });
  it('TC-RBAC-02: an auditor cannot create, edit, decide, allocate, scan or restock', async () => {
    const request = await pending(); as('auditor');
    const before = await prisma.request.count();
    const results = [
      await createRequestForClient(fields()), await updateRequestDetailsForClient(request.id, 1, 'Low', 'x'),
      await decideRequestForClient('approve', request.id, ''), await allocateInventoryForClient({ itemId, quantity: 1, idempotencyKey: crypto.randomUUID() }),
      await scanShipmentCheckpointForClient({ requestId: request.id, checkpointStep: 2 }), await autoRestockItemForClient(itemId),
      await createInventoryItemForClient(form({ name: 'x', sku: 'x', category: 'x', warehouse: 'x' })), await updateInventoryItemForClient(itemId, form({ name: 'x' })),
    ];
    for (const result of results) expect(failed(result)).toMatch(/read-only|Only Procurement Managers/);
    expect(await prisma.request.count()).toBe(before); expect(await stock()).toBe(100); expect(await find(request.id)).toEqual(request);
  });
  it('TC-RBAC-03: an administrator is not automatically an approver', async () => {
    const request = await pending(); as('admin');
    expect(failed(await decideRequestForClient('approve', request.id, ''))).toMatch(/Administrator role does not have/);
    expect((await find(request.id)).status).toBe('PENDING');
  });
  it('TC-RBAC-04: a direct call to the approval endpoint is denied and changes nothing', async () => {
    const request = await pending(); as('staff');
    expect((await decideRequestForClient('approve', request.id, '')).ok).toBe(false);
    expect(await find(request.id)).toEqual(request); expect(await logs(request.id, 'APPROVAL')).toHaveLength(0);
  });

  it('TC-RW-01 and TC-AUD-01: a valid request is saved as pending with an audit entry', async () => {
    as('staff'); const marker = `Reorder ${crypto.randomUUID()}`;
    expect((await createRequestForClient(fields({ justification: marker }))).ok).toBe(true);
    const saved = await prisma.request.findFirstOrThrow({ where: { justification: marker } });
    expect(saved).toMatchObject({ quantity: 50, priority: 'High', status: 'PENDING', requestedById: staffId, itemId });
    const [entry] = await logs(saved.id, 'CREATION');
    expect(entry).toMatchObject({ userId: staffId, requestId: saved.id, ipAddress: '203.0.113.7' }); expect(entry.description).toContain('PENDING');
  });
  it('TC-RW-02: missing fields are rejected with a message and nothing is created', async () => {
    as('staff'); const before = await prisma.request.count();
    expect((await createRequestForClient(fields({ quantity: '' }))).ok).toBe(false);
    expect(failed(await createRequestForClient(fields({ quantity: '0' })))).toContain('Quantity must be at least 1');
    expect((await createRequestForClient(fields({ justification: '' }))).ok).toBe(false);
    expect(await prisma.request.count()).toBe(before);
  });
  it('TC-RW-03 and TC-AUD-02: approval records the manager, time and status change', async () => {
    const request = await pending(); as('manager'); const start = Date.now();
    expect((await decideRequestForClient('approve', request.id, 'Go ahead')).ok).toBe(true);
    const saved = await find(request.id);
    expect(saved).toMatchObject({ status: 'APPROVED', reviewedById: managerId, reviewNotes: 'Go ahead', currentCheckpoint: 1, shippingStatus: 'SHIPPED' });
    expect(saved.reviewedAt!.getTime()).toBeGreaterThanOrEqual(start - 1000);
    const [entry] = await logs(request.id, 'APPROVAL');
    expect(entry.userId).toBe(managerId); expect(entry.description).toContain('PENDING -> APPROVED');
    expect(await stock()).toBe(100); // Stock rises on receipt, not on approval.
  });
  it('a manager cannot approve a request they created', async () => {
    const own = await prisma.request.create({ data: { quantity: 5, priority: 'Low', justification: 'Own request', itemId, requestedById: managerId, organizationId: orgId } });
    as('manager'); expect(failed(await decideRequestForClient('approve', own.id, ''))).toContain('cannot approve a request you created');
    expect((await find(own.id)).status).toBe('PENDING');
  });
  it('TC-RW-04: rejection needs a reason and records it', async () => {
    const request = await pending(); as('manager');
    expect(failed(await decideRequestForClient('reject', request.id, '  '))).toContain('reason is required');
    expect((await decideRequestForClient('reject', request.id, 'Exceeds current requirement')).ok).toBe(true);
    expect(await find(request.id)).toMatchObject({ status: 'REJECTED', reviewNotes: 'Exceeds current requirement', reviewedById: managerId });
    expect((await logs(request.id, 'REJECTION'))[0].description).toContain('PENDING -> REJECTED');
  });
  it('TC-RW-05: a returned request is corrected and goes back to pending', async () => {
    const request = await pending(100); as('manager');
    expect((await decideRequestForClient('return', request.id, 'Reduce requested quantity to 50.')).ok).toBe(true);
    expect(await find(request.id)).toMatchObject({ status: 'RETURNED', reviewNotes: 'Reduce requested quantity to 50.' });
    as('staff'); expect((await updateRequestDetailsForClient(request.id, 50, 'Medium', 'Corrected')).ok).toBe(true);
    expect(await find(request.id)).toMatchObject({ status: 'PENDING', quantity: 50, reviewedById: null });
    expect(await logs(request.id, 'RESUBMISSION')).toHaveLength(1);
  });
  it('TC-AUD-03: the database itself refuses to change or delete audit records', async () => {
    const entry = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.auditLog.update({ where: { id: entry.id }, data: { description: 'tampered' } })).rejects.toThrow('append-only');
    await expect(prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow('append-only');
    expect(await prisma.auditLog.findUniqueOrThrow({ where: { id: entry.id } })).toEqual(entry);
  });

  it('TC-TXN-01: simultaneous allocations of 80 and 50 from 100 never over-allocate', async () => {
    as('manager');
    const results = await Promise.all([80, 50].map(quantity => allocateInventoryForClient({ itemId, quantity, idempotencyKey: crypto.randomUUID() })));
    expect(results.filter(result => result.ok)).toHaveLength(1); expect([20, 50]).toContain(await stock());
  });
  it('TC-TXN-02: simultaneous allocations of 40 and 30 both succeed and leave 30', async () => {
    as('manager');
    const results = await Promise.all([40, 30].map(quantity => allocateInventoryForClient({ itemId, quantity, idempotencyKey: crypto.randomUUID() })));
    expect(results.every(result => result.ok)).toBe(true); expect(await stock()).toBe(30);
  });
  it('TC-TXN-03: repeating the same allocation deducts stock once', async () => {
    as('manager'); const input = { itemId, quantity: 20, idempotencyKey: crypto.randomUUID() };
    const first = await allocateInventoryForClient(input); expect(await allocateInventoryForClient(input)).toEqual(first);
    expect(await stock()).toBe(80); expect(await prisma.inventoryAllocation.count({ where: { idempotencyKey: input.idempotencyKey } })).toBe(1);
  });

  it('TC-ERR-01: a failure while saving a request stores nothing, hides internals and allows a retry', async () => {
    as('staff'); const marker = `Retry ${crypto.randomUUID()}`; context.failure = true;
    const message = failed(await createRequestForClient(fields({ justification: marker })));
    expect(message).toContain('nothing was saved'); expect(message).not.toContain('10.0.0.5');
    expect(await prisma.request.count({ where: { justification: marker } })).toBe(0);
    context.failure = false; expect((await createRequestForClient(fields({ justification: marker }))).ok).toBe(true);
    expect(await prisma.request.count({ where: { justification: marker } })).toBe(1);
  });
  it('TC-ERR-02: a failure midway through an allocation restores stock', async () => {
    as('manager'); context.failure = true; const idempotencyKey = crypto.randomUUID();
    expect((await allocateInventoryForClient({ itemId, quantity: 30, idempotencyKey })).ok).toBe(false);
    expect(await stock()).toBe(100); expect(await prisma.inventoryAllocation.count({ where: { idempotencyKey } })).toBe(0);
  });
});

describe('Inventory maintenance', () => {
  let item: { id: string; sku: string };
  const details = (over: Record<string, string> = {}) => form({ name: 'Maintained item', category: 'Test', stock: '40', originalStock: '40', maxStock: '100', threshold: '10', warehouse: 'Bay 1', unitCost: '1250.50', ...over });
  beforeAll(async () => {
    as('staff'); context.failure = false;
    const sku = `MNT-${Date.now()}`;
    expect((await createInventoryItemForClient(form({ name: 'Maintained item', sku, category: 'Test', stock: '40', maxStock: '100', threshold: '10', warehouse: 'Bay 1', unitCost: '' }))).ok).toBe(true);
    item = await prisma.inventoryItem.findFirstOrThrow({ where: { sku } });
  });
  it('explains a duplicate SKU instead of failing silently', async () => {
    as('staff'); expect(failed(await createInventoryItemForClient(details({ sku: item.sku })))).toContain('already in use');
  });
  it('lets managers edit details, not staff, and audits the change', async () => {
    as('staff'); expect(failed(await updateInventoryItemForClient(item.id, details()))).toContain('Only Procurement Managers');
    as('manager'); expect((await updateInventoryItemForClient(item.id, details())).ok).toBe(true);
    expect(Number((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).unitCost)).toBe(1250.5);
    expect(await prisma.auditLog.count({ where: { actionType: 'ITEM_UPDATE', description: { contains: item.sku } } })).toBe(1);
    expect(failed(await updateInventoryItemForClient(item.id, details()))).toContain('Nothing was changed');
  });
  it('requires a reason for stock adjustments and detects a stale form', async () => {
    as('manager');
    expect(failed(await updateInventoryItemForClient(item.id, details({ stock: '38' })))).toContain('reason');
    expect(failed(await updateInventoryItemForClient(item.id, details({ stock: '38', originalStock: '41', stockReason: 'count' })))).toContain('while you were editing');
    expect(failed(await updateInventoryItemForClient(item.id, details({ stock: '101', stockReason: 'count' })))).toContain('maximum capacity');
    expect((await updateInventoryItemForClient(item.id, details({ stock: '38', stockReason: 'Two damaged' }))).ok).toBe(true);
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { actionType: 'STOCK_ADJUSTMENT', description: { contains: item.sku } } });
    expect(entry.description).toContain('40 -> 38'); expect(entry.description).toContain('Two damaged');
  });
  it('does not let one workspace edit the items of another', async () => {
    const other = await prisma.organization.create({ data: { name: `Other ${Date.now()}`, inventoryItems: { create: { sku: 'OTHER', name: 'Other', category: 'x', warehouse: 'x', stock: 1 } } }, include: { inventoryItems: true } });
    as('manager'); expect(failed(await updateInventoryItemForClient(other.inventoryItems[0].id, details()))).toContain('not found');
  });
});
