import Link from 'next/link';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
import { codeLabel, formatDateTime, roleLabel } from '@/lib/format';
import { auditQuery } from '@/lib/audit-query';

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ q?: string; action?: string; days?: string; user?: string; page?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');
  const query = await searchParams;
  const page = Math.floor(Math.min(100000, Math.max(1, Number(query.page) || 1)));
  const where = auditQuery(user.organizationId, query);
  const [logs, total, members, actions] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { user: { select: { name: true, role: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 25, skip: (page - 1) * 25 }),
    prisma.auditLog.count({ where }),
    prisma.user.findMany({ where: { organizationId: user.organizationId }, select: { id: true, name: true } }),
    prisma.auditLog.findMany({ where: { organizationId: user.organizationId }, distinct: ['actionType'], select: { actionType: true } }),
  ]);
  const params = new URLSearchParams({ q: query.q || '', action: query.action || '', days: query.days || '', user: query.user || '' });
  const pageLink = (number: number) => `/dashboard/audit-log?${params}&page=${number}`;
  const inputStyle = 'px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white dark:bg-slate-900 dark:border-slate-600';
  return <>
    <header className="flex flex-wrap gap-4 justify-between mb-6">
      <div><h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">Audit Trail</h2><p className="text-slate-600 dark:text-slate-400 mt-1">A permanent record of every request, stock and access change. Entries cannot be edited or deleted. Times are Philippine time.</p></div>
      <a href={`/api/audit-log/export?${params}`} className="self-start px-4 py-2.5 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-lg text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">Export filtered CSV (up to 5,000 events)</a>
    </header>
    <form action="/dashboard/audit-log" className="flex flex-wrap gap-3 p-5 mb-6 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm bg-white dark:bg-slate-800">
      <input name="q" defaultValue={query.q} maxLength={100} aria-label="Search audit details, IP, request ID" placeholder="Search details, IP, request ID" className={inputStyle} />
      <select name="days" defaultValue={query.days || ''} aria-label="Audit date range" className={inputStyle}>
        <option value="">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="365">Last 365 days</option>
      </select>
      <select name="user" defaultValue={query.user || ''} aria-label="Audit actor" className={inputStyle}>
        <option value="">All current members</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
      </select>
      <select name="action" defaultValue={query.action || ''} aria-label="Audit action" className={inputStyle}>
        <option value="">All actions</option>{actions.map(action => <option key={action.actionType} value={action.actionType}>{codeLabel(action.actionType)}</option>)}
      </select>
      <button className="bg-blue-600 text-white px-4 py-2 rounded-lg">Apply filters</button>
    </form>
    <div role="region" aria-label="Scrollable audit history" tabIndex={0} className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm bg-white dark:bg-slate-800">
      <table className="min-w-[1100px] w-full text-left text-sm"><caption className="sr-only">Audit event history</caption>
        <thead><tr>{['Timestamp', 'User', 'Role', 'Action', 'Request', 'Details', 'IP'].map(title => <th key={title} scope="col" className="p-4 text-xs font-bold text-slate-700 dark:text-slate-300">{title}</th>)}</tr></thead>
        <tbody>{logs.map(log => <tr key={log.id} className="border-t border-slate-100 dark:border-slate-700 align-top">
          <td className="p-4 whitespace-nowrap"><time dateTime={log.createdAt.toISOString()}>{formatDateTime(log.createdAt)}</time></td><td className="p-4">{log.user.name}</td><td className="p-4">{roleLabel(log.user.role)}</td><td className="p-4">{codeLabel(log.actionType)}</td>
          <td className="p-4">{log.requestId ? <Link href={`/dashboard/requests/${log.requestId}`} className="text-blue-600 dark:text-blue-400 underline">{log.requestId.slice(0, 8)}</Link> : '—'}</td>
          <td className="p-4">{log.description}</td><td className="p-4">{log.ipAddress || 'unknown'}</td>
        </tr>)}</tbody>
      </table>
      {logs.length === 0 && <p role="status" className="p-8">No events match these filters.</p>}
    </div>
    <nav aria-label="Audit pagination" className="flex gap-4 items-center mt-4">
      <span>{total} events · Page {page}</span>
      {page > 1 && <Link href={pageLink(page - 1)} className="text-blue-600 dark:text-blue-400">Previous</Link>}
      {page * 25 < total && <Link href={pageLink(page + 1)} className="text-blue-600 dark:text-blue-400">Next</Link>}
    </nav>
  </>;
}
