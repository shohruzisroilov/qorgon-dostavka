import { PrismaClient } from '@prisma/client';

/**
 * Prisma client singleton.
 *
 * Nega singleton: har bir `new PrismaClient()` o'zining connection pool'ini
 * ochadi. Dev rejimida hot-reload har saqlashda yangi modul yuklaydi va
 * pool'lar to'planib, Postgres'ning `max_connections` chegarasini to'ldiradi
 * ("too many clients already"). `globalThis`ga bog'lash reload'lar orasida
 * bitta instansiyani saqlaydi.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'warn', 'error']
        : ['warn', 'error'],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
