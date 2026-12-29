import { notFound, redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { itemOptions } from '@/lib/item-options';
import AccessRestricted from '@/app/_components/AccessRestricted';
import InventoryItemForm from '@/app/_components/InventoryItemForm';

export default async function EditInventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');
  if (user.role !== 'ADMIN' && user.role !== 'PROCUREMENT_MANAGER') {
    return <AccessRestricted title="You cannot edit inventory items" message="Procurement Managers and Administrators maintain item details and stock counts. Ask one of them to make this change." backHref="/dashboard/inventory" backLabel="View inventory" />;
  }
  const item = await prisma.inventoryItem.findFirst({ where: { id: (await params).id, organizationId: user.organizationId } });
  if (!item) notFound();
  const { id, name, sku, category, stock, maxStock, threshold, warehouse, unitCost } = item;
  return <InventoryItemForm item={{ id, name, sku, category, stock, maxStock, threshold, warehouse, unitCost: unitCost === null ? null : Number(unitCost) }} {...await itemOptions(user.organizationId)} />;
}
