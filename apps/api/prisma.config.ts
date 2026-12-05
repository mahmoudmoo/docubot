import { config as loadEnv } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

import { resolveEnvFiles } from './src/config/env-files';

// Same dotenv lookup as the API (apps/api/.env → .env → .env.example outside production),
// so `pnpm db:*` works on a fresh clone. Real process env always wins.
loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, __dirname), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // The CLI (migrate, studio) prefers DIRECT_URL: on Neon, DATABASE_URL is the PgBouncer pooled
    // endpoint the app uses, and migrations need a direct session (advisory locks, DDL). This is
    // Prisma 7's replacement for the schema's `directUrl`. Locally both are the same database, so
    // DIRECT_URL is optional. The running API never reads it (see PrismaService).
    url: process.env.DIRECT_URL ?? env('DATABASE_URL'),
  },
});
