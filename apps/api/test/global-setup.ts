import { execSync } from 'node:child_process';
import { join } from 'node:path';

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

declare global {
  var __PG_CONTAINER__: StartedPostgreSqlContainer | undefined;
}

/**
 * Jest globalSetup for the integration suite: one Postgres 16 + pgvector database per run,
 * migrated once with the committed migrations (the same `migrate deploy` production uses).
 *
 * Set TEST_DATABASE_URL to reuse an existing empty database instead (e.g. `db-test` from
 * docker-compose.yml on port 5433); otherwise a throwaway Testcontainers instance is started.
 * The URL is handed to test files through process.env, which Jest workers inherit.
 */
export default async function globalSetup(): Promise<void> {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('docubot_test')
      .withUsername('docubot')
      .withPassword('docubot')
      .start();
    globalThis.__PG_CONTAINER__ = container;
    url = container.getConnectionUri();
  }

  execSync('pnpm exec prisma migrate deploy', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
  process.env.TEST_DATABASE_URL = url;
}
