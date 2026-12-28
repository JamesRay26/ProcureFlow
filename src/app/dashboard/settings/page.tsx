import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import SettingsClient from './SettingsClient';

export default async function SettingsPage() {
  const current = await getCurrentUser();
  if (!current) redirect('/');
  const user = await prisma.user.findUnique({ where: { id: current.id }, include: { organization: { include: { members: true } } } });

  if (!user || !user.organization) redirect('/dashboard');

  const isAdmin = user.role === 'ADMIN' || user.role === 'SYSTEM_ADMIN';

  const members = user.organization.members.map(m => ({
    id: m.id,
    name: m.name,
    email: m.email,
    role: m.role,
    isSelf: m.id === user!.id,
  }));

  return (
    <SettingsClient 
      isAdmin={isAdmin} 
      orgName={user.organization.name}
      orgId={user.organization.id}
      members={members}
      currentUserRole={user.role}
    />
  );
}
