import prisma from './prisma';

/** Categories and warehouses already used by this workspace, for form suggestions. */
export async function itemOptions(organizationId: string) {
  const [categories, warehouses] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { organizationId }, distinct: ['category'], select: { category: true }, orderBy: { category: 'asc' } }),
    prisma.inventoryItem.findMany({ where: { organizationId }, distinct: ['warehouse'], select: { warehouse: true }, orderBy: { warehouse: 'asc' } }),
  ]);
  return { categories: categories.map(row => row.category), warehouses: warehouses.map(row => row.warehouse) };
}
