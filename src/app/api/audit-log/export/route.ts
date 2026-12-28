import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { auditQuery, csvCell } from '@/lib/audit-query';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user?.organizationId) return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const logs = await prisma.auditLog.findMany({ where: auditQuery(user.organizationId, query), include: { user: { select: { name: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5000 });
  const rows = [['Timestamp', 'User', 'Action', 'Request ID', 'Details', 'IP'], ...logs.map(log => [log.createdAt.toISOString(), log.user.name, log.actionType, log.requestId || '', log.description, log.ipAddress || 'unknown'])];
  return new Response('\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="procureflow-audit.csv"', 'Cache-Control': 'private, no-store' } });
}
