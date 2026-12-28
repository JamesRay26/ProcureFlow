import prisma from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { redirect } from 'next/navigation';
import InventoryClient, { InventoryItemData } from './InventoryClient';
import AllocateStockForm from '@/app/_components/AllocateStockForm';

export default async function InventoryPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (!user.organizationId) redirect('/dashboard');

  const [dbItems, pendingRequests] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { name: 'asc' }
    }),
    prisma.request.findMany({
      where: { organizationId: user.organizationId, OR: [{ status: { in: ['PENDING', 'RETURNED'] } }, { status: 'APPROVED', shippingStatus: { not: 'DELIVERED' } }] },
      orderBy: { createdAt: 'asc' },
      select: { id: true, itemId: true, quantity: true, status: true }
    })
  ]);

  const pendingMap = new Map<string, { id: string; quantity: number; status: string }>();
  for (const r of pendingRequests) {
    pendingMap.set(r.itemId, { id: r.id, quantity: r.quantity, status: r.status });
  }

  const items: InventoryItemData[] = dbItems.map(item => {
    let status = 'In Stock';
    if (item.stock === 0) status = 'Out of Stock';
    else if (item.stock <= item.threshold) status = 'Low Stock';
    
    const pending = pendingMap.get(item.id);

    return {
      id: item.sku,
      dbId: item.id,
      name: item.name,
      category: item.category,
      stock: item.stock,
      stockMax: item.maxStock,
      threshold: item.threshold,
      warehouse: item.warehouse,
      unitCost: item.unitCost === null ? null : Number(item.unitCost),
      status,
      pendingRequest: pending ? pending : null,
    };
  });

  return <>
    {user.role === 'PROCUREMENT_MANAGER' && <AllocateStockForm items={dbItems.map(({ id, name, stock }) => ({ id, name, stock }))} />}
    <InventoryClient initialItems={items} userRole={user.role} />
  </>;
}
