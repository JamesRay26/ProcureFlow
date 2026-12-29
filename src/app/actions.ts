/* 
 * CS 490 SENIOR CAPSTONE - ROLE-BASED ACCESS CONTROL (RBAC) & WORKFLOW ENGINE
 * Full compliance with User Stories & Test Cases:
 * - TC-RBAC-01: Prevent Warehouse Staff from Approving or Rejecting Requests
 * - TC-RBAC-02: Verify Auditor Has Read-Only Access
 * - TC-RBAC-03: Restrict Administrator Based on Assigned Permissions
 * - TC-RBAC-04: Block Unauthorized Direct API or URL Access
 * - TC-RW-01 to TC-RW-05: Restocking Workflow (Create, Validate, Approve, Reject with Reason, Return & Resubmit)
 * - TC-AUD-01 to TC-AUD-03: Audit Trail (Traceable Creation, Status Changes, Immutable Logs)
 * - TC-TXN-01 to TC-TXN-03 & TC-ERR-01 to TC-ERR-02: ACID Transactions, Anti-Race Conditions, Safe Rollbacks
 */
'use server';

import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { getCurrentUser, getIpAddress } from '@/lib/session';
import { 
  inventoryItemSchema, 
  requestCreationSchema, 
  requestUpdateSchema,
  approvalActionSchema 
} from '@/lib/validations';
import { LOGISTICS_CHECKPOINTS } from '@/lib/logistics';
import { ActionError, describeError } from '@/lib/action-error';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

/**
 * TC-RBAC-02: Read-Only enforcement for Auditor role
 */
function assertNotAuditor(role: string, actionName: string) {
  if (role === 'AUDITOR') {
    throw new ActionError(`Forbidden: Auditors have read-only access and cannot perform ${actionName}.`);
  }
  if (!['ADMIN', 'PROCUREMENT_MANAGER', 'WAREHOUSE_STAFF'].includes(role)) throw new ActionError('Forbidden: Unrecognized role.');
}

function parseCost(value: FormDataEntryValue | null) {
  return value === null || value === '' ? null : Number(value);
}

/**
 * Creates a new inventory item
 * Enforces: TC-RBAC-02 (Auditors read-only), Zod validation, ACID logging
 */
export async function createInventoryItem(data: FormData) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'inventory item creation');

  // Week 7 Checklist: Runtime Validation Boundaries (Zod)
  const validation = inventoryItemSchema.safeParse({
    name: data.get('name'),
    sku: data.get('sku'),
    category: data.get('category'),
    stock: Number(data.get('stock') || '0'),
    maxStock: Number(data.get('maxStock') || '100'),
    threshold: Number(data.get('threshold') || '10'),
    warehouse: data.get('warehouse'),
    unitCost: parseCost(data.get('unitCost')),
  });

  if (!validation.success) {
    const errorMsg = validation.error.issues.map((e: { message: string }) => e.message).join(', ');
    throw new ActionError(`Validation Error: ${errorMsg}`);
  }

  const { name, sku, category, stock, maxStock, threshold, warehouse, unitCost } = validation.data;
  if (await prisma.inventoryItem.findUnique({ where: { sku_organizationId: { sku, organizationId: user.organizationId } }, select: { id: true } })) {
    throw new ActionError(`Validation Error: SKU ${sku} is already in use. Choose a different SKU.`);
  }

  // ACID Transactional Integrity
  await prisma.$transaction([
    prisma.inventoryItem.create({
      data: {
        name,
        sku,
        category,
        stock,
        maxStock,
        threshold,
        warehouse,
        unitCost,
        organizationId: user.organizationId as string,
      },
    }),
    prisma.auditLog.create({
      data: {
        actionType: 'CREATION',
        description: `Created new inventory item: ${name} (${sku}) at ${warehouse}`,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    }),
  ]);

  revalidatePath('/dashboard/inventory');
}

/**
 * Updates an item's details. The SKU is permanent. A changed stock count needs a
 * reason and is written to the audit trail with the old and new quantities.
 */
export async function updateInventoryItem(itemId: string, data: FormData) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');
  assertNotAuditor(user.role, 'inventory changes');
  if (user.role !== 'ADMIN' && user.role !== 'PROCUREMENT_MANAGER') {
    throw new ActionError('Forbidden: Only Procurement Managers and Administrators can edit inventory items.');
  }
  if (!z.string().uuid().safeParse(itemId).success) throw new ActionError('Item not found.');
  const organizationId = user.organizationId;

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${itemId} AND "organizationId" = ${organizationId} FOR UPDATE`;
    const item = await tx.inventoryItem.findFirst({ where: { id: itemId, organizationId } });
    if (!item) throw new ActionError('Item not found.');

    const validation = inventoryItemSchema.safeParse({
      name: data.get('name'),
      sku: item.sku,
      category: data.get('category'),
      stock: Number(data.get('stock') || NaN),
      maxStock: Number(data.get('maxStock') || NaN),
      threshold: Number(data.get('threshold') || NaN),
      warehouse: data.get('warehouse'),
      unitCost: parseCost(data.get('unitCost')),
    });
    if (!validation.success) {
      throw new ActionError(`Validation Error: ${validation.error.issues.map(issue => issue.message).join(', ')}`);
    }
    const next = validation.data;
    const reason = String(data.get('stockReason') || '').trim().slice(0, 300);

    if (next.stock !== item.stock) {
      // The form was opened with this count; stop if stock moved in the meantime.
      if (Number(data.get('originalStock')) !== item.stock) {
        throw new ActionError(`Stock changed to ${item.stock} while you were editing. Reload the page and try again.`);
      }
      if (!reason) throw new ActionError('Validation Error: Enter a reason for the stock adjustment.');
    }

    const oldCost = item.unitCost === null ? 'not set' : item.unitCost.toString();
    const newCost = next.unitCost === null ? 'not set' : new Prisma.Decimal(next.unitCost).toString();
    const changes = [
      next.name !== item.name && `name: ${item.name} -> ${next.name}`,
      next.category !== item.category && `category: ${item.category} -> ${next.category}`,
      next.warehouse !== item.warehouse && `warehouse: ${item.warehouse} -> ${next.warehouse}`,
      next.maxStock !== item.maxStock && `maximum: ${item.maxStock} -> ${next.maxStock}`,
      next.threshold !== item.threshold && `reorder level: ${item.threshold} -> ${next.threshold}`,
      newCost !== oldCost && `unit cost: ${oldCost} -> ${newCost}`,
    ].filter(Boolean);
    if (changes.length === 0 && next.stock === item.stock) throw new ActionError('Nothing was changed.');

    await tx.inventoryItem.update({
      where: { id: item.id },
      data: { name: next.name, category: next.category, stock: next.stock, maxStock: next.maxStock, threshold: next.threshold, warehouse: next.warehouse, unitCost: next.unitCost },
    });
    const ipAddress = await getIpAddress();
    if (changes.length) {
      await tx.auditLog.create({ data: { actionType: 'ITEM_UPDATE', description: `Updated ${item.name} (${item.sku}). ${changes.join('; ')}.`, ipAddress, userId: user.id, organizationId } });
    }
    if (next.stock !== item.stock) {
      await tx.auditLog.create({ data: { actionType: 'STOCK_ADJUSTMENT', description: `Stock of ${item.name} (${item.sku}) adjusted: ${item.stock} -> ${next.stock}. Reason: "${reason}".`, ipAddress, userId: user.id, organizationId } });
    }
  });

  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard');
}

/**
 * TC-RW-01: Create a Valid Restocking Request
 * TC-RW-02: Validate Required Restocking Request Fields
 * TC-AUD-01: Record Creation of a Restocking Request
 * TC-ERR-01: Handle Database Failure During Request Creation Safely
 */
export async function createRequest(data: FormData) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'request creation');

  // TC-RW-02: Runtime Validation Boundaries (Zod)
  const rawQuantity = data.get('quantity');
  const parsedQuantity = rawQuantity !== null && rawQuantity !== '' ? Number(rawQuantity) : NaN;

  const validation = requestCreationSchema.safeParse({
    itemId: data.get('itemId'),
    quantity: parsedQuantity,
    priority: data.get('priority'),
    justification: (data.get('justification') as string) || undefined,
  });

  if (!validation.success) {
    const errorMsg = validation.error.issues.map((e: { message: string }) => e.message).join(', ');
    throw new ActionError(`Validation Error: ${errorMsg}`);
  }

  const { itemId, quantity, priority, justification } = validation.data;

  // Multi-tenant check with Left-Prefix index
  const item = await prisma.inventoryItem.findFirst({
    where: { id: itemId, organizationId: user.organizationId },
  });
  if (!item) throw new ActionError('Item not found in organization inventory');

  // TC-RW-01 & TC-AUD-01: Interactive ACID Transaction (Atomic Request Creation + Audit Log)
  await prisma.$transaction(async (tx) => {
    const req = await tx.request.create({
      data: {
        quantity,
        priority,
        justification,
        status: 'PENDING',
        itemId: item.id,
        requestedById: user.id,
        organizationId: user.organizationId as string,
      },
    });

    await tx.auditLog.create({
      data: {
        actionType: 'CREATION',
        description: `Initiated restocking request for ${quantity}x ${item.name} (Initial Status: PENDING)`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');
}

/**
 * TC-RW-03: Approve a Pending Restocking Request
 * TC-RBAC-01: Prevent Warehouse Staff from Approving
 * TC-RBAC-02: Prevent Auditor from Approving
 * TC-RBAC-03: Restrict Administrator from Approving without assigned role
 * TC-TXN-01: Prevent Simultaneous Inventory Over-Allocation
 * TC-TXN-02: Process Valid Simultaneous Inventory Allocations
 * TC-TXN-03: Prevent Duplicate Processing of the Same Allocation
 * TC-AUD-02: Record Approval Details in Audit Trail
 */
export async function approveRequest(requestId: string, notes?: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');
  
  // TC-RBAC-01: Block Warehouse Staff
  if (user.role === 'WAREHOUSE_STAFF') {
    throw new ActionError('Forbidden: Warehouse Staff are denied from approving requests.');
  }

  // TC-RBAC-02: Block Auditor
  assertNotAuditor(user.role, 'approval');

  // TC-RBAC-03: Separation of Duties - Admin does not automatically approve procurement decisions
  if (user.role === 'ADMIN' || user.role === 'SYSTEM_ADMIN') {
    throw new ActionError('Forbidden: Administrator role does not have Approve Request permission. Restocking decisions are reserved for Procurement Managers.');
  }

  // Authorize only Procurement Manager
  if (user.role !== 'PROCUREMENT_MANAGER') {
    throw new ActionError('Forbidden: Only authorized Procurement Managers can approve restocking requests.');
  }

  const validation = approvalActionSchema.safeParse({ requestId, notes });
  if (!validation.success) {
    throw new ActionError('Invalid request parameters');
  }

  // Interactive ACID Transaction: Prevents Race Conditions & Over-Allocation
  await prisma.$transaction(async (tx) => {
    const req = await tx.request.findFirst({
      where: { id: requestId, organizationId: user.organizationId as string },
      include: { item: true },
    });
    if (!req) throw new ActionError('Request not found');

    // TC-TXN-03: Prevent Duplicate Processing
    if (req.status === 'APPROVED') {
      throw new ActionError('Duplicate processing rejected: Request has already been approved and allocated.');
    }
    if (req.status !== 'PENDING') {
      throw new ActionError('Only pending requests can be approved.');
    }
    // Separation of duties: another manager must approve a manager's own request.
    if (req.requestedById === user.id) {
      throw new ActionError('Forbidden: You cannot approve a request you created. Another Procurement Manager must approve it.');
    }

    const previousStatus = req.status;

    // TC-TXN-01 & TC-TXN-02: Safe stock allocation / update
    // Incoming stock becomes available only after final warehouse receipt.

    await tx.request.update({
      where: { id: req.id, status: 'PENDING', organizationId: user.organizationId as string },
      data: { 
        status: 'APPROVED',
        // Dispatch starts at the first checkpoint; later scans move it forward.
        shippingStatus: LOGISTICS_CHECKPOINTS[0].shippingStatus,
        currentCheckpoint: 1,
        reviewNotes: notes?.trim() || null,
        reviewedAt: new Date(),
        reviewedById: user.id,
        estimatedArrival: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        latitude: LOGISTICS_CHECKPOINTS[0].lat,
        longitude: LOGISTICS_CHECKPOINTS[0].lng,
      },
    });

    // TC-AUD-02: Record Approval details in Audit Trail
    await tx.auditLog.create({
      data: {
        actionType: 'APPROVAL',
        description: notes 
          ? `Approved by ${user.name} with notes: "${notes}". Status changed: ${previousStatus} -> APPROVED. Incoming shipment: ${req.quantity} units; stock unchanged until receipt.`
          : `Approved by ${user.name}. Status changed: ${previousStatus} -> APPROVED. Incoming shipment: ${req.quantity} units of ${(req.item?.name || 'requested item')}; stock unchanged until receipt.`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/approvals');
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/inventory');
}

/**
 * TC-RW-04: Reject a Pending Restocking Request
 * TC-RBAC-01: Prevent Warehouse Staff from Rejecting
 * TC-RBAC-02: Prevent Auditor from Rejecting
 * TC-RBAC-03: Restrict Administrator from Rejecting without assigned permission
 * TC-AUD-02: Record Rejection Details & Reason in Audit Trail
 */
export async function rejectRequest(requestId: string, notes?: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');
  
  if (user.role === 'WAREHOUSE_STAFF') {
    throw new ActionError('Forbidden: Warehouse Staff are denied from rejecting requests.');
  }

  assertNotAuditor(user.role, 'rejection');

  if (user.role === 'ADMIN' || user.role === 'SYSTEM_ADMIN') {
    throw new ActionError('Forbidden: Administrator role does not have rejection permission. Only Procurement Managers can reject requests.');
  }

  if (user.role !== 'PROCUREMENT_MANAGER') {
    throw new ActionError('Forbidden: Only Procurement Managers can reject restocking requests.');
  }

  // TC-RW-04: Reason is required for rejections
  if (!notes || notes.trim().length === 0) {
    throw new ActionError('Validation Error: A rejection reason is required to reject a restocking request.');
  }

  const validation = approvalActionSchema.safeParse({ requestId, notes });
  if (!validation.success) {
    throw new ActionError('Invalid request parameters');
  }

  await prisma.$transaction(async (tx) => {
    const req = await tx.request.findFirst({
      where: { id: requestId, organizationId: user.organizationId as string },
      include: { item: true },
    });
    if (!req) throw new ActionError('Request not found');

    if (req.status !== 'PENDING') {
      throw new ActionError('Only pending requests can be rejected.');
    }

    const previousStatus = req.status;

    await tx.request.update({
      where: { id: req.id, status: 'PENDING', organizationId: user.organizationId as string },
      data: { 
        status: 'REJECTED',
        reviewNotes: notes.trim(),
        reviewedAt: new Date(),
        reviewedById: user.id,
      },
    });

    // TC-AUD-02: Record Rejection in Audit Trail
    await tx.auditLog.create({
      data: {
        actionType: 'REJECTION',
        description: `Rejected by ${user.name}. Reason: "${notes.trim()}". Status changed: ${previousStatus} -> REJECTED.`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/approvals');
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');
}

/**
 * TC-RW-05: Return a Request for Correction
 * Sets status to RETURNED and records manager feedback
 */
export async function returnRequest(requestId: string, notes?: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');
  
  if (user.role === 'WAREHOUSE_STAFF') {
    throw new ActionError('Forbidden: Warehouse Staff cannot return requests.');
  }

  assertNotAuditor(user.role, 'return for correction');

  if (user.role !== 'PROCUREMENT_MANAGER') {
    throw new ActionError('Forbidden: Only Procurement Managers can return requests for correction.');
  }

  if (!notes || notes.trim().length === 0) {
    throw new ActionError('Validation Error: Please provide notes explaining what needs correction before returning.');
  }
  if (!approvalActionSchema.safeParse({ requestId, notes }).success) throw new ActionError('Invalid request parameters');

  await prisma.$transaction(async (tx) => {
    const req = await tx.request.findFirst({
      where: { id: requestId, organizationId: user.organizationId as string },
      include: { item: true },
    });
    if (!req) throw new ActionError('Request not found');

    if (req.status !== 'PENDING') {
      throw new ActionError('Only pending requests can be returned.');
    }

    const previousStatus = req.status;

    await tx.request.update({
      where: { id: req.id, status: 'PENDING', organizationId: user.organizationId as string },
      data: { 
        status: 'RETURNED',
        reviewNotes: notes.trim(),
        reviewedAt: new Date(),
        reviewedById: user.id,
      },
    });

    // TC-AUD-02: Record Return in Audit Trail
    await tx.auditLog.create({
      data: {
        actionType: 'RETURNED',
        description: `Returned for correction by ${user.name}. Manager Instructions: "${notes.trim()}". Status changed: ${previousStatus} -> RETURNED.`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/approvals');
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');
}

/**
 * TC-RW-05: Requester corrects and resubmits request
 * Rule: Requester can edit when PENDING or RETURNED. Once APPROVED or REJECTED, cannot be altered.
 * If status was RETURNED, resubmitting returns it to PENDING!
 */
export async function updateRequestDetails(requestId: string, quantity: number, priority: string, justification: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'editing request');

  // Runtime Validation Boundaries (Zod)
  const validation = requestUpdateSchema.safeParse({
    requestId,
    quantity,
    priority,
    justification,
  });

  if (!validation.success) {
    const errorMsg = validation.error.issues.map((e: { message: string }) => e.message).join(', ');
    throw new ActionError(`Validation Error: ${errorMsg}`);
  }

  const req = await prisma.request.findUnique({
    where: { id: requestId, organizationId: user.organizationId as string },
    include: { item: true }
  });
  
  if (!req) throw new ActionError('Request not found');
  if (req.requestedById !== user.id) throw new ActionError('Forbidden: Only the requester can edit this request.');

  // Once approved or rejected, automatically cannot be altered
  if (req.status === 'APPROVED' || req.status === 'REJECTED') {
    throw new ActionError('Order is locked. Requests that have been approved or rejected cannot be altered.');
  }

  const previousStatus = req.status;
  // TC-RW-05: When returned request is corrected and resubmitted, status returns to PENDING
  const nextStatus = 'PENDING';

  await prisma.$transaction([
    prisma.request.update({
      where: { id: requestId, organizationId: user.organizationId as string, requestedById: user.id, status: req.status },
      data: {
        quantity: validation.data.quantity,
        priority: validation.data.priority,
        justification: validation.data.justification,
        status: nextStatus,
        reviewNotes: null, // Clear correction notice once resubmitted
        reviewedAt: null,
        reviewedById: null,
      },
    }),
    prisma.auditLog.create({
      data: {
        actionType: previousStatus === 'RETURNED' ? 'RESUBMISSION' : 'MODIFICATION',
        description: previousStatus === 'RETURNED'
          ? `Corrected and resubmitted by requester ${user.name} (Qty: ${validation.data.quantity}, Priority: ${validation.data.priority}). Status returned: RETURNED -> PENDING.`
          : `Request #${req.id.slice(0, 8)} updated by requester (Qty: ${validation.data.quantity}, Priority: ${validation.data.priority}).`,
        requestId: req.id,
        userId: user.id,
        ipAddress: await getIpAddress(),
        organizationId: user.organizationId as string,
      },
    }),
  ]);
  
  revalidatePath(`/dashboard/requests/${requestId}`);
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard/approvals');
}

/**
 * Admin Action: Update Organization Name
 * Only accessible by ADMIN role
 */
export async function updateOrganizationName(newName: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  if (user.role !== 'ADMIN' && user.role !== 'SYSTEM_ADMIN') {
    throw new ActionError('Forbidden: Only administrators can change the organization name.');
  }

  if (!newName || newName.trim().length < 2) {
    throw new ActionError('Organization name must be at least 2 characters.');
  }
  if (newName.trim().length > 100) throw new ActionError('Organization name must be 100 characters or fewer.');

  await prisma.$transaction([
    prisma.organization.update({
      where: { id: user.organizationId },
      data: { name: newName.trim() },
    }),
    prisma.auditLog.create({
      data: {
        actionType: 'SETTINGS_CHANGE',
        description: `Organization name updated to "${newName.trim()}" by ${user.name}.`,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    }),
  ]);

  revalidatePath('/dashboard');
  revalidatePath('/dashboard/settings');
}

/**
 * Admin Action: Update a team member's role
 * Only accessible by ADMIN role
 */
export async function updateMemberRole(memberId: string, newRole: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  if (user.role !== 'ADMIN' && user.role !== 'SYSTEM_ADMIN') {
    throw new ActionError('Forbidden: Only administrators can change member roles.');
  }

  const validRoles = ['ADMIN', 'PROCUREMENT_MANAGER', 'WAREHOUSE_STAFF', 'AUDITOR'];
  if (!validRoles.includes(newRole)) {
    throw new ActionError(`Invalid role: ${newRole}`);
  }

  const member = await prisma.user.findFirst({
    where: { id: memberId, organizationId: user.organizationId },
  });
  if (!member) throw new ActionError('Member not found in your organization.');

  // Prevent admin from changing their own role
  if (member.id === user.id) {
    throw new ActionError('You cannot change your own role. Ask another administrator.');
  }

  const previousRole = member.role;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: memberId },
      data: { role: newRole },
    }),
    prisma.auditLog.create({
      data: {
        actionType: 'ROLE_CHANGE',
        description: `Role changed for ${member.name} (${member.email}): ${previousRole} -> ${newRole} by ${user.name}.`,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    }),
  ]);

  revalidatePath('/dashboard/team');
  revalidatePath('/dashboard/settings');
}

/**
 * Admin Action: Remove a team member from the organization
 * Only accessible by ADMIN role
 */
export async function removeMember(memberId: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  if (user.role !== 'ADMIN' && user.role !== 'SYSTEM_ADMIN') {
    throw new ActionError('Forbidden: Only administrators can remove team members.');
  }

  const member = await prisma.user.findFirst({
    where: { id: memberId, organizationId: user.organizationId },
  });
  if (!member) throw new ActionError('Member not found in your organization.');

  // Prevent admin from removing themselves
  if (member.id === user.id) {
    throw new ActionError('You cannot remove yourself from the organization.');
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: memberId },
      data: { organizationId: null },
    }),
    prisma.auditLog.create({
      data: {
        actionType: 'MEMBER_REMOVED',
        description: `${member.name} (${member.email}, ${member.role}) was removed from the organization by ${user.name}.`,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    }),
  ]);

  revalidatePath('/dashboard/team');
  revalidatePath('/dashboard/settings');
}


/**
 * Scan a shipment at a sorting center or warehouse checkpoint
 * Enforces: TC-RBAC-02 (Auditors read-only), ACID transaction, ETA recalculation
 */
export async function scanShipmentCheckpoint({
  requestId,
  checkpointStep,
  notes,
}: {
  requestId: string;
  checkpointStep: number;
  notes?: string;
}) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'shipment scanning');

  if (!Number.isInteger(checkpointStep) || checkpointStep < 1 || checkpointStep > 4) {
    throw new ActionError('Invalid checkpoint step. Must be between 1 and 4.');
  }

  if (notes && notes.length > 500) throw new ActionError('Scan notes must be 500 characters or fewer.');
  const checkpoint = LOGISTICS_CHECKPOINTS[checkpointStep - 1];

  await prisma.$transaction(async (tx) => {
    const req = await tx.request.findFirst({
      where: { id: requestId, organizationId: user.organizationId as string },
      include: { item: true },
    });
    if (!req) throw new ActionError('Shipment request not found');

    if (req.status !== 'APPROVED') {
      throw new ActionError('Cannot scan shipment: Restocking request is not in APPROVED status.');
    }
    if (req.shippingStatus === 'DELIVERED') throw new ActionError('Shipment already delivered.');
    if (checkpointStep !== req.currentCheckpoint + 1) throw new ActionError('Scan the next checkpoint in sequence.');

    const newEta = new Date(Date.now() + checkpoint.etaHours * 60 * 60 * 1000);

    // Update request with new checkpoint, location coordinates, ETA, and shipping status
    await tx.request.update({
      where: { id: req.id, currentCheckpoint: req.currentCheckpoint, shippingStatus: req.shippingStatus },
      data: {
        currentCheckpoint: checkpointStep,
        shippingStatus: checkpoint.shippingStatus,
        latitude: checkpoint.lat,
        longitude: checkpoint.lng,
        estimatedArrival: newEta,
      },
    });

    // Record shipment scan event
    if (checkpointStep === 4) {
      const received = await tx.inventoryItem.updateMany({
        where: { id: req.itemId, organizationId: user.organizationId as string, stock: { lte: req.item.maxStock - req.quantity } },
        data: { stock: { increment: req.quantity } },
      });
      if (received.count !== 1) throw new ActionError('Receiving would exceed warehouse capacity. Resolve capacity before retrying.');
    }

    await tx.shipmentScan.create({
      data: {
        requestId: req.id,
        checkpointStep,
        checkpointName: checkpoint.title,
        // The last stop is the warehouse that ordered the stock.
        location: checkpointStep === 4 ? req.item.warehouse : checkpoint.location,
        action: checkpoint.action,
        notes: notes || null,
        latitude: checkpoint.lat,
        longitude: checkpoint.lng,
        scannedById: user.id,
        organizationId: user.organizationId as string,
      },
    });

    // Record in immutable audit trail
    await tx.auditLog.create({
      data: {
        actionType: 'SHIPMENT_SCAN',
        description: `Shipment #${req.id.slice(0, 8)} scanned at Step ${checkpointStep} (${checkpoint.title}) by ${user.name}. Status: ${checkpoint.shippingStatus}.`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/tracking');
  revalidatePath('/dashboard/requests');
  revalidatePath(`/dashboard/requests/${requestId}`);
  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard');
}

/**
 * 1-Click Smart Automated Restock for a single inventory item
 * Auto-calculates optimal quantity: maxStock - currentStock
 */
export async function autoRestockItem(itemId: string) {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'automated restocking');

  const item = await prisma.inventoryItem.findFirst({
    where: { id: itemId, organizationId: user.organizationId },
  });
  if (!item) throw new ActionError('Inventory item not found');

  // Calculate optimal replenishment quantity to reach full capacity
  if (item.stock > item.threshold) throw new ActionError('Item is above the restocking threshold.');
  const quantity = item.maxStock - item.stock;
  if (quantity <= 0) throw new ActionError('Item is already at capacity.');
  const priority = item.stock === 0 ? 'High' : item.stock <= Math.floor(item.threshold / 2) ? 'High' : 'Medium';
  const justification = `Automated Replenishment: Current stock (${item.stock}) is at or below threshold (${item.threshold}). Auto-calculated +${quantity} units to restore optimal capacity (${item.maxStock}).`;

  let createdId = '';

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${itemId} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
    const active = await tx.request.findFirst({ where: { itemId, organizationId: user.organizationId as string,
      OR: [{ status: { in: ['PENDING', 'RETURNED'] } }, { status: 'APPROVED', shippingStatus: { not: 'DELIVERED' } }] } });
    if (active) throw new ActionError('An active replenishment request already exists for this item.');
    const req = await tx.request.create({
      data: {
        quantity,
        priority,
        justification,
        status: 'PENDING',
        itemId: item.id,
        requestedById: user.id,
        organizationId: user.organizationId as string,
      },
    });
    createdId = req.id;

    await tx.auditLog.create({
      data: {
        actionType: 'CREATION',
        description: `Automated replenishment initiated for ${quantity}x ${item.name} (${item.sku}) by ${user.name}`,
        requestId: req.id,
        ipAddress: await getIpAddress(),
        userId: user.id,
        organizationId: user.organizationId as string,
      },
    });
  });

  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');

  return { success: true, requestId: createdId, itemName: item.name, quantity };
}

/**
 * Batch Action: Auto-restock ALL items currently below threshold in 1 click
 */
export async function autoRestockAllLowStock() {
  const user = await getCurrentUser();
  if (!user || !user.organizationId) throw new ActionError('Unauthorized');

  assertNotAuditor(user.role, 'batch automated restocking');

  const allItems = await prisma.inventoryItem.findMany({
    where: { organizationId: user.organizationId },
  });

  const lowStockItems = allItems.filter(i => i.stock <= i.threshold);
  if (lowStockItems.length === 0) {
    return { count: 0, message: 'All items are currently at optimal stock levels.' };
  }

  // Check which items already have pending requests so we avoid redundant duplicates
  const pendingRequests = await prisma.request.findMany({
    where: {
      organizationId: user.organizationId,
      OR: [{ status: { in: ['PENDING', 'RETURNED'] } }, { status: 'APPROVED', shippingStatus: { not: 'DELIVERED' } }],
    },
    select: { itemId: true },
  });
  const pendingItemIds = new Set(pendingRequests.map(r => r.itemId));

  const itemsToRestock = lowStockItems.filter(i => !pendingItemIds.has(i.id));
  if (itemsToRestock.length === 0) {
    return { count: 0, message: 'All low stock items already have pending restock requests.' };
  }

  let createdCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const item of itemsToRestock.sort((a, b) => a.id.localeCompare(b.id))) {
      await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${item.id} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
      const active = await tx.request.findFirst({ where: { itemId: item.id, organizationId: user.organizationId as string,
        OR: [{ status: { in: ['PENDING', 'RETURNED'] } }, { status: 'APPROVED', shippingStatus: { not: 'DELIVERED' } }] } });
      if (active) continue;
      const quantity = item.maxStock - item.stock;
      if (quantity <= 0) continue;
      const priority = item.stock === 0 ? 'High' : 'Medium';
      const justification = `Automated Batch Replenishment: Stock (${item.stock}) <= threshold (${item.threshold}). Replenishing +${quantity} units.`;

      const req = await tx.request.create({
        data: {
          quantity,
          priority,
          justification,
          status: 'PENDING',
          itemId: item.id,
          requestedById: user.id,
          organizationId: user.organizationId as string,
        },
      });

      await tx.auditLog.create({
        data: {
          actionType: 'CREATION',
          description: `Batch auto-restock: Created request for ${quantity}x ${item.name} (${item.sku})`,
          requestId: req.id,
          ipAddress: await getIpAddress(),
          userId: user.id,
          organizationId: user.organizationId as string,
        },
      });
      createdCount++;
    }
  });

  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard/requests');
  revalidatePath('/dashboard');

  return { count: createdCount, message: `${createdCount} restock request${createdCount === 1 ? '' : 's'} created and sent for manager approval.` };
}

/** Outbound stock allocation is distinct from incoming procurement. */
export async function allocateInventory(input: { itemId: string; quantity: number; idempotencyKey: string }) {
  const user = await getCurrentUser();
  if (!user?.organizationId) throw new ActionError('Unauthorized');
  if (user.role !== 'PROCUREMENT_MANAGER') throw new ActionError('Forbidden: Only Procurement Managers can allocate inventory.');
  const data = z.object({ itemId: z.string().uuid(), quantity: z.number().int().positive().max(1000000), idempotencyKey: z.string().uuid() }).parse(input);
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${data.itemId} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
    const prior = await tx.inventoryAllocation.findUnique({ where: { organizationId_idempotencyKey: { organizationId: user.organizationId as string, idempotencyKey: data.idempotencyKey } } });
    if (prior) {
      if (prior.itemId !== data.itemId || prior.quantity !== data.quantity) throw new ActionError('Idempotency key already used for different allocation.');
      return prior;
    }
    // One conditional UPDATE is the stock guard, not a stale read/then-write.
    const updated = await tx.inventoryItem.updateMany({ where: { id: data.itemId, organizationId: user.organizationId as string, stock: { gte: data.quantity } }, data: { stock: { decrement: data.quantity } } });
    if (updated.count !== 1) throw new ActionError('Insufficient stock or item not found.');
    const allocation = await tx.inventoryAllocation.create({ data: { ...data, organizationId: user.organizationId as string, userId: user.id } });
    await tx.auditLog.create({ data: { actionType: 'ALLOCATION', description: `Allocated ${data.quantity} units from item ${data.itemId}; allocation ${allocation.id}.`, organizationId: user.organizationId as string, userId: user.id, ipAddress: await getIpAddress() } });
    return allocation;
  });
  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard');
  return { allocationId: result.id };
}

// Expected operation errors must be returned as data: Next.js intentionally
// masks thrown Server Action messages in production.
async function clientResult<T>(work: () => Promise<T>) {
  try { return { ok: true as const, data: await work() }; }
  catch (error) {
    if (!(error instanceof ActionError)) console.error('Server action failed', error instanceof Error ? error.name : 'UnknownError');
    return { ok: false as const, error: describeError(error) };
  }
}
export async function scanShipmentCheckpointForClient(input: Parameters<typeof scanShipmentCheckpoint>[0]) {
  return clientResult(() => scanShipmentCheckpoint(input));
}
export async function allocateInventoryForClient(input: Parameters<typeof allocateInventory>[0]) {
  return clientResult(() => allocateInventory(input));
}
export async function createInventoryItemForClient(data: FormData) {
  return clientResult(() => createInventoryItem(data));
}
export async function updateInventoryItemForClient(itemId: string, data: FormData) {
  return clientResult(() => updateInventoryItem(itemId, data));
}
export async function createRequestForClient(data: FormData) {
  return clientResult(() => createRequest(data));
}
export async function decideRequestForClient(decision: 'approve' | 'reject' | 'return', requestId: string, notes: string) {
  return clientResult(() => {
    if (decision === 'approve') return approveRequest(requestId, notes);
    if (decision === 'reject') return rejectRequest(requestId, notes);
    if (decision === 'return') return returnRequest(requestId, notes);
    throw new ActionError('Invalid request parameters');
  });
}
export async function updateRequestDetailsForClient(requestId: string, quantity: number, priority: string, justification: string) {
  return clientResult(() => updateRequestDetails(requestId, quantity, priority, justification));
}
export async function autoRestockItemForClient(itemId: string) {
  return clientResult(() => autoRestockItem(itemId));
}
export async function autoRestockAllLowStockForClient() {
  return clientResult(() => autoRestockAllLowStock());
}
export async function updateOrganizationNameForClient(newName: string) {
  return clientResult(() => updateOrganizationName(newName));
}
export async function updateMemberRoleForClient(memberId: string, newRole: string) {
  return clientResult(() => updateMemberRole(memberId, newRole));
}
export async function removeMemberForClient(memberId: string) {
  return clientResult(() => removeMember(memberId));
}
