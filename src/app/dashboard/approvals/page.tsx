import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
import AccessRestricted from '@/app/_components/AccessRestricted';
import { formatPeso, roleLabel, timeAgo, formatDateTime } from '@/lib/format';
import ApprovalsClient from './ApprovalsClient';

export default async function ApprovalsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');

  // TC-RBAC-04: Block Unauthorized Direct API or URL Access
  // "GIVEN a Warehouse Staff user does not have approval permission
  //  WHEN the user directly accesses the approval API or URL
  //  THEN the system denies access and makes no changes to the request."
  if (user.role === 'WAREHOUSE_STAFF') {
    return <AccessRestricted title="The approval queue is for managers" message="Warehouse Staff can create and track requests. Decisions are made by a Procurement Manager." backHref="/dashboard/requests" backLabel="View requests" />;
  }

  const allRequests = await prisma.request.findMany({
    where: { 
      organizationId: user.organizationId
    },
    include: { item: true, requestedBy: true, reviewedBy: { select: { name: true } } },
    orderBy: { createdAt: 'desc' }
  });

  const formattedRequests = allRequests.map(req => ({
    id: req.id,
    shortId: req.id.slice(0, 8).toUpperCase(),
    title: req.item.name,
    requester: req.requestedBy.name,
    time: timeAgo(req.createdAt),
    priority: req.priority,
    status: req.status, // PENDING, APPROVED, REJECTED, RETURNED
    reviewNotes: req.reviewNotes || undefined,
    decision: req.reviewedAt ? `${formatDateTime(req.reviewedAt)} by ${req.reviewedBy?.name || 'a former member'}` : undefined,
    // Real figure from the item record. Never shown when no unit cost is recorded.
    price: req.item.unitCost === null ? 'Not set' : formatPeso(Number(req.item.unitCost) * req.quantity),
    desc: `${req.item.sku}, ${req.item.category}`,
    qty: req.quantity,
    isOwn: req.requestedById === user.id,
    requesterRole: roleLabel(req.requestedBy.role),
    email: req.requestedBy.email,
    justification: req.justification || 'No justification provided.',
    initials: req.requestedBy.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase(),
    stock: req.item.stock,
    maxStock: req.item.maxStock,
    threshold: req.item.threshold,
    warehouse: req.item.warehouse,
  }));

  return <ApprovalsClient requests={formattedRequests} userRole={user.role} />;
}
