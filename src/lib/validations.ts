import { z } from 'zod';

// Week 7 Checklist: Runtime Validation Boundaries (Zod)
// Parse every incoming API/form payload through safeParse() before handing to Prisma CRUD methods.

export const inventoryItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(100),
  sku: z.string().trim().min(1, 'SKU is required').max(50),
  category: z.string().trim().min(1, 'Category is required').max(50),
  stock: z.number().int().min(0, 'Stock cannot be negative'),
  maxStock: z.number().int().min(1, 'Max stock must be at least 1'),
  threshold: z.number().int().min(0, 'Threshold cannot be negative'),
  warehouse: z.string().trim().min(1, 'Warehouse location is required').max(150),
  unitCost: z.number().min(0, 'Unit cost cannot be negative').max(9999999999, 'Unit cost is too large').nullable(),
}).refine(data => data.stock <= data.maxStock && data.threshold <= data.maxStock,
  'Stock and threshold cannot exceed maximum capacity');

export const requestCreationSchema = z.object({
  itemId: z.string().uuid('Valid item ID is required'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
  priority: z.enum(['Low', 'Medium', 'High']),
  justification: z.string().trim().min(1, 'Justification is required').max(2000),
});

export const requestUpdateSchema = z.object({
  requestId: z.string().uuid('Valid request ID is required'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
  priority: z.enum(['Low', 'Medium', 'High']),
  justification: z.string().trim().min(1, 'Justification is required').max(2000),
});

export const approvalActionSchema = z.object({
  requestId: z.string().uuid('Valid request ID is required'),
  notes: z.string().max(500).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
});

export const registrationSchema = loginSchema.extend({
  password: z.string().min(12).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password exceeds bcrypt byte limit'),
  name: z.string().trim().min(2).max(100),
  accountType: z.enum(['admin', 'employee']),
  companyName: z.string().trim().min(2).max(100).optional(),
}).refine(data => data.accountType !== 'admin' || !!data.companyName, 'Company name is required');

export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(['ADMIN', 'PROCUREMENT_MANAGER', 'WAREHOUSE_STAFF', 'AUDITOR']),
});
