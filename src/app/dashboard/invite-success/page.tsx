import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';

// Compatibility for old presentation links. Invitations now use the guarded
// team workflow and configured public origin, never a localhost share URL.
export default async function InviteSuccessPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (user.role !== 'ADMIN') redirect('/dashboard');
  redirect('/dashboard/team');
}
