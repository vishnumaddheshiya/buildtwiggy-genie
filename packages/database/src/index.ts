import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __twiggyPrisma?: PrismaClient;
};

export function createPrismaClient(url?: string): PrismaClient {
  return new PrismaClient({
    ...(url ? { datasources: { db: { url } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export const prisma: PrismaClient =
  globalForPrisma.__twiggyPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__twiggyPrisma = prisma;
}

export * from '@prisma/client';
