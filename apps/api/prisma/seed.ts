/**
 * `pnpm db:seed` entry point (configured in prisma.config.ts). Seeds the Smile Care demo.
 * See seed/seed-demo.ts for what is written.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';
import { z } from 'zod';

import { createAiProviders } from '../src/ai/ai.providers';
import { resolveEnvFiles } from '../src/config/env-files';
import { AI_PROVIDERS } from '../src/config/env.schema';
import { createPrismaClient } from '../src/database/prisma-client';
import { VectorRepository } from '../src/database/vector.repository';
import { seedDemo } from './seed/seed-demo';

const SeedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Required and never defaulted: a demo account with a well-known password on a deployed
  // database would be an open door.
  SEED_OWNER_PASSWORD: z.string().min(12, 'SEED_OWNER_PASSWORD must be at least 12 characters'),
  AI_PROVIDER: z.enum(AI_PROVIDERS).default('fake'),
  GEMINI_API_KEY: z.string().trim().min(1).optional(),
  GEMINI_EMBEDDING_MODEL: z.string().trim().min(1).default('gemini-embedding-001'),
  // Unused by the seed (it only embeds), but part of the provider factory's input.
  GEMINI_CHAT_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
});

async function main(): Promise<void> {
  const logger = pino({ name: 'seed' });
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = SeedEnvSchema.parse(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const { created } = await seedDemo({
      prisma,
      vectors: new VectorRepository(prisma),
      embedder: createAiProviders(env).embedding,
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
