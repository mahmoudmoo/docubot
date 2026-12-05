import { createPrismaClient } from '../src/database/prisma-client';
import { type PrismaClient } from '../src/generated/prisma/client';

/** URL of the migrated test database prepared by global-setup.ts. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is not set — run through `pnpm test:integration`');
  }
  return url;
}

/**
 * Empties every application table (keeps `_prisma_migrations`). Tables are read from the
 * catalog so new models are covered without touching this helper.
 */
export async function truncateAll(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) {
    return;
  }
  const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
  // Table names come from pg_catalog, not from input.
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

/**
 * Registers Jest hooks for a test file that uses the database: a fresh, empty database
 * before each test and a closed pool after the file. Call at the top of a `describe`.
 */
export function useTestDatabase(): { readonly prisma: PrismaClient } {
  let prisma: PrismaClient | undefined;

  beforeAll(() => {
    prisma = createPrismaClient(testDatabaseUrl());
  });

  beforeEach(async () => {
    if (prisma) {
      await truncateAll(prisma);
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  return {
    get prisma(): PrismaClient {
      if (!prisma) {
        throw new Error('useTestDatabase(): prisma is only available inside hooks and tests');
      }
      return prisma;
    },
  };
}
