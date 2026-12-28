import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';
import { itemOptions } from '@/lib/item-options';
import AccessRestricted from '@/app/_components/AccessRestricted';
import InventoryItemForm from '@/app/_components/InventoryItemForm';

export default async function NewInventoryItemPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');
  // TC-RBAC-02: auditors are read-only. The server action enforces this as well.
  if (user.role === 'AUDITOR') {
    return <AccessRestricted title="Auditors cannot add inventory" message="Your auditor account can view every inventory record but cannot create or change them." backHref="/dashboard/inventory" backLabel="View inventory" />;
  }
  return <InventoryItemForm {...await itemOptions(user.organizationId)} />;
}
