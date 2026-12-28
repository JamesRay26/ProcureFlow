import prisma from '@/lib/prisma';
import { Plus, Search } from 'lucide-react';
import { codeLabel, formatDate } from '@/lib/format';
import ReadOnlyBadge from '@/app/_components/ReadOnlyBadge';
import Link from 'next/link';
import { Prisma } from '@prisma/client';
import { getCurrentUser } from '@/lib/session';
import { redirect } from 'next/navigation';

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const query = await searchParams;
  const q = (query.q || '').trim().replace(/^#/, '').slice(0, 100);
  const page = Math.floor(Math.min(10000, Math.max(1, Number(query.page) || 1)));
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');

  const where: Prisma.RequestWhereInput = { organizationId: user.organizationId,
    ...(q ? { OR: [{ id: { contains: q, mode: 'insensitive' } }, { item: { name: { contains: q, mode: 'insensitive' } } }, { item: { sku: { contains: q, mode: 'insensitive' } } }, { requestedBy: { name: { contains: q, mode: 'insensitive' } } }] } : {}),
    ...(['PENDING', 'APPROVED', 'RETURNED', 'REJECTED'].includes(query.status || '') ? { status: query.status } : {}),
  };
  const total = await prisma.request.count({ where });
  const pageLink = (number: number) => `/dashboard/requests?${new URLSearchParams({ q, status: query.status || '', page: String(number) })}`;
  const dbRequests = await prisma.request.findMany({
    where, skip: (page - 1) * 20, take: 20,
    include: { item: true, requestedBy: true },
    orderBy: { createdAt: 'desc' }
  });

  const requests = dbRequests.map(req => ({
    rawId: req.id, 
    id: req.id.slice(0, 8).toUpperCase(),
    name: req.item.name,
    qty: req.quantity,
    warehouse: req.item.warehouse,
    priority: req.priority,
    status: req.status === 'PENDING' 
      ? 'Pending'
      : req.status === 'APPROVED' 
      ? 'Approved' 
      : req.status === 'RETURNED'
      ? 'Returned'
      : 'Rejected',
    by: req.requestedBy.name,
    date: formatDate(req.createdAt)
  }));

  const isAuditor = user.role === 'AUDITOR';

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-end mb-8">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">Procurement Requests</h2>
          <p className="text-slate-600 font-medium mt-1 dark:text-slate-400">Every restocking request and where it stands.</p>
        </div>
        <div className="flex items-center gap-3">
          {isAuditor ? (
            <ReadOnlyBadge />
          ) : (
            <Link href="/dashboard/requests/new" className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-sm transition-colors">
              <Plus className="w-5 h-5" /> New Request
            </Link>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden mb-8">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
          <form action="/dashboard/requests" className="w-full flex gap-2 flex-wrap items-center">
            <div className="relative w-full sm:w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600 dark:text-slate-400" />
            <input 
              type="text" 
              name="q" defaultValue={q} aria-label="Search requests"
              placeholder="Search by ID, item, SKU or requester" 
              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
            />
            </div>
            <select name="status" defaultValue={query.status || ''} aria-label="Request status" className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
              <option value="">All statuses</option>
              {['PENDING', 'APPROVED', 'RETURNED', 'REJECTED'].map(status => <option key={status} value={status}>{codeLabel(status)}</option>)}
            </select>
            <button className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white" type="submit">Search / Filter</button>
          </form>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Request ID</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Item Name</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Qty</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Warehouse</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Priority</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Status</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Requested By</th>
                <th className="px-6 py-4 text-xs font-bold text-slate-700 dark:text-slate-300">Date</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700/50">
              {requests.map((req, i) => (
                <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="px-6 py-4 text-sm font-bold text-blue-600 dark:text-blue-400">#{req.id}</td>
                  <td className="px-6 py-4 text-sm font-bold text-slate-900 dark:text-slate-100">{req.name}</td>
                  <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-400">{req.qty}</td>
                  <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-400">{req.warehouse}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold ${
                      req.priority === 'High' ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400' :
                      req.priority === 'Medium' ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' :
                      'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                    }`}>
                      {req.priority}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold ${
                      req.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' :
                      req.status === 'Returned' ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' :
                      req.status === 'Rejected' ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400' :
                      req.status === 'Draft' ? 'bg-slate-100 text-slate-600 dark:bg-slate-500/10 dark:text-slate-400' :
                      'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400'
                    }`}>
                      {req.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-400">{req.by}</td>
                  <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-400">{req.date}</td>
                  <td className="px-6 py-4 text-right">
                    <a href={`/dashboard/requests/${req.rawId}`} className="text-blue-600 dark:text-blue-400 hover:underline font-bold text-sm">
                      View
                    </a>
                  </td>
                </tr>
              ))}
              {requests.length === 0 && <tr><td colSpan={9} className="px-6 py-12 text-center text-sm text-slate-600 dark:text-slate-400">{q || query.status ? 'No requests match this search.' : 'No requests yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center">
          <p className="text-sm text-slate-600 dark:text-slate-400 font-medium">Showing {requests.length} of {total} results</p>
          <div className="flex gap-1">
            {page > 1 && <Link href={pageLink(page - 1)} className="p-2 text-blue-600 dark:text-blue-400">Previous</Link>}
            <span className="p-2">Page {page}</span>
            {page * 20 < total && <Link href={pageLink(page + 1)} className="p-2 text-blue-600 dark:text-blue-400">Next</Link>}
          </div>
        </div>
      </div>
    </>
  );
}
