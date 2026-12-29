// Week 7 Backend & Database Lead Audit Compliance
// Item 3.1: Global Prisma Singleton Pattern to Prevent Hot Module Replacement (HMR) Connection Leaks
// Ensures local Next.js development reuses a single PrismaClient instance rather than opening new TCP connection pools on every code edit.

import { PrismaClient } from '@prisma/client';

const prismaClientSingleton = () => {
  // Neon's integration provides POSTGRES_PRISMA_URL: the pooled address with Prisma's
  // pgbouncer flag. Elsewhere DATABASE_URL is used.
  const pooled = process.env.POSTGRES_PRISMA_URL;
  return pooled ? new PrismaClient({ datasourceUrl: pooled }) : new PrismaClient();
};

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof prismaClientSingleton> };

const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
