import { Package, FileText, CheckCircle2, AlertTriangle, Plus } from 'lucide-react';
import { formatDate, startOfToday } from '@/lib/format';
import ReadOnlyBadge from '@/app/_components/ReadOnlyBadge';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');

  if (!user.organizationId) {
    return (
      <div className="max-w-md mx-auto mt-20 bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Welcome to ProcureFlow</h2>
        <p className="text-slate-600 dark:text-slate-400 mb-6">Your account has been created, but you are not yet assigned to an organization.</p>
        <p className="text-sm font-medium text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-100">
          Please ask your administrator to invite you to their workspace, then sign in again.
        </p>
        <div className="mt-8 pt-6 border-t border-slate-100">
          <form action="/api/auth/logout" method="POST">
            <button type="submit" className="text-blue-600 dark:text-blue-400 font-bold hover:underline">Sign out</button>
          </form>
        </div>
      </div>
    );
  }

  const pendingRequestsCount = await prisma.request.count({
    where: { organizationId: user.organizationId, status: 'PENDING' }
  });

  const approvedTodayCount = await prisma.request.count({
    where: { organizationId: user.organizationId, status: 'APPROVED', reviewedAt: { gte: startOfToday() } }
  });

  // An item needs attention at its own reorder level, not at a fixed number.
  const lowStock = { organizationId: user.organizationId, stock: { lte: prisma.inventoryItem.fields.threshold } };
  const [criticalStockItems, actualLowStockCount, actualTotalCount] = await Promise.all([
    prisma.inventoryItem.findMany({ where: lowStock, orderBy: [{ stock: 'asc' }, { name: 'asc' }], take: 6 }),
    prisma.inventoryItem.count({ where: lowStock }),
    prisma.inventoryItem.count({ where: { organizationId: user.organizationId } }),
  ]);

  const dbRequests = await prisma.request.findMany({
    where: { organizationId: user.organizationId },
    include: { item: true, requestedBy: true },
    orderBy: { createdAt: 'desc' },
    take: 5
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
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">Dashboard</h2>
          <p className="text-slate-600 font-medium mt-1 dark:text-slate-400">Requests and stock that need attention today</p>
        </div>
        {isAuditor ? (
          <ReadOnlyBadge />
        ) : (
          <Link href="/dashboard/requests/new" className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-sm shadow-blue-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0">
            <Plus className="w-5 h-5" /> New Request
          </Link>
        )}
      </div>

      {/* Stat Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        
        {/* Pending Card */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 border-l-4 border-l-blue-500 hover:shadow-md transition-shadow">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Pending requests</p>
              <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">{pendingRequestsCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <FileText className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Approved Card */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 border-l-4 border-l-emerald-500 hover:shadow-md transition-shadow">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Approved today</p>
              <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">{approvedTodayCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Alerts Card */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 border-l-4 border-l-amber-500 hover:shadow-md transition-shadow">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Low stock items</p>
              <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">{actualLowStockCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Total Inv Card */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 border-l-4 border-l-slate-400 hover:shadow-md transition-shadow">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Inventory items</p>
              <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">{actualTotalCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-400">
              <Package className="w-6 h-6" />
            </div>
          </div>
        </div>

      </div>

      {/* Critical / Urgent Stock Items */}
      {criticalStockItems.length > 0 && (
        <div className="bg-red-50 dark:bg-red-900/10 rounded-2xl border border-red-200 dark:border-red-800 shadow-sm overflow-hidden mb-8">
          <div className="p-5 border-b border-red-200 dark:border-red-800 flex justify-between items-center bg-red-100/50 dark:bg-red-900/20">
            <h3 className="text-lg font-extrabold text-red-700 dark:text-red-400 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" /> 
              At or below reorder level
            </h3>
            <Link href="/dashboard/inventory" className="text-sm font-bold text-red-700 dark:text-red-400 hover:underline">
              View All
            </Link>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {criticalStockItems.map((item) => (
              <div key={item.id} className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-red-100 dark:border-red-800/50 flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-slate-100 truncate">{item.name}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">SKU: {item.sku}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className={`font-extrabold text-base ${item.stock === 0 ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {item.stock} left
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">Reorder at {item.threshold}</p>
                  </div>
                  {!isAuditor && (
                    <Link
                      href="/dashboard/inventory"
                      className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
                    >
                      Restock
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden mb-8">
        <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center bg-slate-50/50 dark:bg-slate-800/50">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">Recent requests</h3>
          <Link href="/dashboard/requests" className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
            View all
          </Link>
        </div>
        
        {requests.length === 0 ? (
          <div className="p-8 text-center text-slate-600 dark:text-slate-400 font-medium">
            No requests found. Create a new request to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700">
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Request ID</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Item Name</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Qty</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Warehouse</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Priority</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Status</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Requested By</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-600 dark:text-slate-400">Date</th>
                  <th className="px-6 py-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                {requests.map((req, i) => (
                  <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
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
                      <Link href={`/dashboard/requests/${req.rawId}`} className="text-blue-600 dark:text-blue-400 hover:underline font-bold text-sm">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
