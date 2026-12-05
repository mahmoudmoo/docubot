/**
 * `pnpm db:seed` entry point (configured in prisma.config.ts). Seeds the Smile Care demo.
 * See seed/seed-demo.ts for what is written.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';
import { z } from 'zod';

import { FakeAiProvider } from '../src/ai/fake-ai.provider';
import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { VectorRepository } from '../src/database/vector.repository';
import { seedDemo } from './seed/seed-demo';

import type { EmbeddingProvider } from '../src/ai/embedding-provider';

const SeedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Required and never defaulted: a demo account with a well-known password on a deployed
  // database would be an open door.
  SEED_OWNER_PASSWORD: z.string().min(12, 'SEED_OWNER_PASSWORD must be at least 12 characters'),
  AI_PROVIDER: z.enum(['fake', 'gemini']).default('fake'),
});

function createEmbedder(provider: 'fake' | 'gemini'): EmbeddingProvider {
  if (provider === 'gemini') {
    // TODO(DOC-11): use the Gemini embedding provider once the ingestion pipeline adds it.
    throw new Error('AI_PROVIDER=gemini is not available yet (DOC-11); use AI_PROVIDER=fake');
  }
  return new FakeAiProvider();
}

async function main(): Promise<void> {
  const logger = pino({ name: 'seed' });
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = SeedEnvSchema.parse(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const { created } = await seedDemo({
      prisma,
      vectors: new VectorRepository(prisma),
      embedder: createEmbedder(env.AI_PROVIDER),
      ownerPassword: env.SEED_OWNER_PASSWORD,
    });
    logger.info(created ? 'Demo data seeded' : 'Demo data already present — nothing to do');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  pino({ name: 'seed' }).error(error instanceof Error ? error.message : error, 'Seed failed');
  process.exitCode = 1;
});
