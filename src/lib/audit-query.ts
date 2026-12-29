import { Prisma } from '@prisma/client';

export function auditQuery(organizationId: string, query: { q?: string; action?: string; days?: string; user?: string }): Prisma.AuditLogWhereInput {
  const q = (query.q || '').slice(0, 100);
  const days = Number(query.days);
  return {
    organizationId,
    ...(q ? { OR: [{ description: { contains: q, mode: 'insensitive' } }, { ipAddress: { contains: q, mode: 'insensitive' } }, { requestId: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(query.action ? { actionType: query.action.slice(0, 50) } : {}),
    ...(query.user ? { userId: query.user.slice(0, 100) } : {}),
    ...([7, 30, 365].includes(days) ? { createdAt: { gte: new Date(Date.now() - days * 86400000) } } : {}),
  };
}

export function csvCell(value: string) {
  // Quoting alone does not stop spreadsheet formula execution.
  const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
