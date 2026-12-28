import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';
import AccessRestricted from '@/app/_components/AccessRestricted';
import NewRequestClient from './NewRequestClient';

export default async function NewRequestPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');
  // TC-RBAC-02: auditors are read-only. The server action enforces this as well.
  if (user.role === 'AUDITOR') {
    return <AccessRestricted title="Auditors cannot create requests" message="Your auditor account can view every request and its history but cannot submit or change them." backHref="/dashboard/requests" backLabel="View requests" />;
  }
  return <NewRequestClient />;
}
