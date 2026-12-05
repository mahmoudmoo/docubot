import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient, type Prisma } from '../generated/prisma/client';

/** Prisma client options on the `pg` driver adapter (Prisma 7 requires a driver adapter). */
export function prismaClientOptions(connectionString: string): Prisma.PrismaClientOptions {
  return { adapter: new PrismaPg({ connectionString }) };
}

/**
 * Builds a Prisma client for code that runs outside Nest (seed script, test helpers), so
 * every entry point talks to Postgres exactly like {@link PrismaService}.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient(prismaClientOptions(connectionString));
}
