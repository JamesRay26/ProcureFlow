import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { formatDateTime, roleLabel } from '@/lib/format';

const INVITE_ERRORS: Record<string, string> = {
  VALIDATION_ERROR: 'Enter a valid email address and choose a role.',
  CONFLICT: 'That person already belongs to a workspace.',
  RATE_LIMITED: 'Too many invitations were sent recently. Wait 15 minutes and try again.',
  SERVICE_UNAVAILABLE: 'Email delivery has not been set up for this workspace yet. Ask your operator to configure it.',
};

export default async function TeamPage({ searchParams: query }: { searchParams: Promise<{ invite?: string, email?: string, error?: string }> }) {
  const searchParams = await query;
  const current = await getCurrentUser();
  if (!current) redirect('/');
  const user = await prisma.user.findUnique({ where: { id: current.id }, include: { organization: { include: { members: true } } } });

  if (!user || (user.role !== 'SYSTEM_ADMIN' && user.role !== 'ADMIN')) {
    redirect('/dashboard');
  }

  const invitations = user.organizationId ? await prisma.invitation.findMany({
    where: { organizationId: user.organizationId, expiresAt: { gt: new Date() } },
    select: { id: true, email: true, role: true, expiresAt: true }, orderBy: { expiresAt: 'desc' },
  }) : [];
  const members = [...(user.organization?.members ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <header className="mb-8">
        <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">Manage Team</h2>
        <p className="text-slate-600 font-medium mt-1 dark:text-slate-400">Invite people and see who has access.</p>
      </header>

      {searchParams.error && (
        <div role="alert" className="mb-8 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 p-4 rounded-xl border border-red-200 dark:border-red-900">
          <p className="font-bold">The invitation was not sent</p>
          <p className="text-sm mt-0.5">{INVITE_ERRORS[searchParams.error] || 'The email could not be delivered. Try again, and contact your operator if it keeps failing.'}</p>
        </div>
      )}

      {searchParams.invite === 'success' && (
        <div className="mb-8 bg-emerald-50 text-emerald-700 dark:text-emerald-400 p-4 rounded-xl border border-emerald-200 flex items-center gap-3 shadow-sm animate-fade-in-up">
          <div className="w-8 h-8 bg-emerald-100 rounded-full flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          </div>
          <div>
            <p className="font-bold">Invitation sent</p>
            <p className="text-sm">We emailed an invitation link to {searchParams.email}. It expires in 7 days.</p>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white">Invite Team Members</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">They receive an email link to set up their account.</p>
          </div>
        </div>
        
        <form action="/api/invite-user" method="POST" className="flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <label htmlFor="invite-email" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Email address</label>
            <input id="invite-email" type="email" name="email" required placeholder="worker@company.com" className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none" />
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="invite-role" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Role</label>
            <select id="invite-role" name="role" className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none">
              <option value="WAREHOUSE_STAFF">Warehouse Staff</option>
              <option value="PROCUREMENT_MANAGER">Procurement Manager</option>
              <option value="AUDITOR">Auditor</option>
              <option value="ADMIN">Administrator</option>
            </select>
          </div>
          <button type="submit" className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md transition-colors flex items-center gap-2">
            <UserPlus className="w-4 h-4" /> Send invitation
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        <section aria-label="Members" className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="p-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-700">
            <h3 className="font-bold text-slate-900 dark:text-white">Members ({members.length})</h3>
            <Link href="/dashboard/settings" className="text-sm font-semibold text-blue-700 dark:text-blue-400 hover:underline">Change roles</Link>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {members.map(member => (
              <li key={member.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0"><p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{member.name}</p><p className="text-xs text-slate-600 dark:text-slate-400 truncate">{member.email}</p></div>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">{roleLabel(member.role)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Open invitations" className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <h3 className="p-5 font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700">Open invitations ({invitations.length})</h3>
          {invitations.length === 0 ? <p className="p-5 text-sm text-slate-600 dark:text-slate-400">Nobody is waiting to join.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {invitations.map(invitation => (
                <li key={invitation.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0"><p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{invitation.email}</p><p className="text-xs text-slate-600 dark:text-slate-400">Expires {formatDateTime(invitation.expiresAt)}</p></div>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">{roleLabel(invitation.role)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
