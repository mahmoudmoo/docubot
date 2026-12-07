/**
 * `pnpm seed:demo` — creates or updates the public live demo (DOC-24). Safe on production and
 * idempotent; see seed/live-demo.ts for the guarantees. Normally run by the "Seed live demo"
 * GitHub Actions workflow (docs/deploy.md → Live demo).
 *
 * Needs no AI key: documents are queued for the deployed API to embed. With `DEMO_DRAIN_URL`
 * and `CRON_SECRET` set, it then calls the API's drain route until every document is ingested
 * and fails if one is not READY.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';

import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { INGEST_DOCUMENT_JOB } from '../src/ingestion/ingestion.publisher';
import { createPgBoss } from '../src/queue/pg-boss-job-queue';
import { seedLiveDemo, waitForIngestion } from './seed/live-demo';
import { LiveDemoEnvSchema } from './seed/live-demo-env';

async function main(): Promise<void> {
  const logger = pino({ name: 'seed:demo' });
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = LiveDemoEnvSchema.parse(process.env);

  const prisma = createPrismaClient(env.DATABASE_URL);
  const boss = await createPgBoss(env.DATABASE_URL);
  boss.on('error', (error) => {
    logger.error({ err: error }, 'pg-boss error');
  });
  try {
    await boss.start();
    await boss.createQueue(INGEST_DOCUMENT_JOB);
    const result = await seedLiveDemo({
      prisma,
      queue: { send: (name, data, options) => boss.send(name, data, options) },
      publicKey: env.DEMO_BOT_PUBLIC_KEY,
      allowedDomains: env.DEMO_ALLOWED_DOMAINS,
    });
    logger.info(result, result.created ? 'Live demo created' : 'Live demo updated');

    const { DEMO_DRAIN_URL: drainUrl, CRON_SECRET: secret } = env;
    if (drainUrl === undefined || secret === undefined) {
      logger.info('DEMO_DRAIN_URL not set: the API ingests the documents on its next drain');
      return;
    }
    const statuses = await waitForIngestion({
      prisma,
      workspaceId: result.workspaceId,
      timeoutMs: env.DEMO_DRAIN_TIMEOUT_SECONDS * 1000,
      drain: async () => {
        const response = await fetch(drainUrl, { headers: { authorization: `Bearer ${secret}` } });
        if (!response.ok) {
          throw new Error(`Drain request failed with HTTP ${response.status}`);
        }
        logger.info(await response.json(), 'Drained ingestion jobs');
      },
    });
    const notReady = Object.entries(statuses).filter(([, status]) => status !== 'READY');
    if (notReady.length > 0) {
      logger.error({ statuses }, 'Some demo documents are not READY');
      process.exitCode = 1;
      return;
    }
    logger.info({ statuses }, 'All demo documents are READY');
  } finally {
    await boss.stop({ graceful: false, wait: true });
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  pino({ name: 'seed:demo' }).error(error instanceof Error ? error.message : error, 'Seed failed');
  process.exitCode = 1;
});
