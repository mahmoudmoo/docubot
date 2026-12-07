import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { API_URL, E2E_DATABASE_URL, E2E_OWNER_PASSWORD } from './support/env';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Runs once before all specs: drops and recreates the E2E database from the committed
 * migrations (`prisma migrate reset --force`), then seeds the Smile Care demo with the fake
 * AI provider. Every run therefore starts from the same known state, whatever the previous
 * run left behind.
 *
 * Then it creates the public live demo (DOC-24) with `pnpm seed:demo`, as production does: the
 * documents are queued and the already running API (Playwright starts `webServer` before
 * `globalSetup`) ingests them through its CRON_SECRET-protected drain route.
 */
export default function globalSetup(): void {
  execSync('pnpm --filter @docubot/api db:reset', {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: E2E_DATABASE_URL,
      SEED_OWNER_PASSWORD: E2E_OWNER_PASSWORD,
      // Never a real AI call from a test, even if the developer's shell sets another provider.
      AI_PROVIDER: 'fake',
      NODE_ENV: 'test',
    },
  });
  execSync('pnpm --filter @docubot/api seed:demo', {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: E2E_DATABASE_URL,
      NODE_ENV: 'test',
      AI_PROVIDER: 'fake',
      // The web app under test serves the demo page on localhost.
      DEMO_ALLOWED_DOMAINS: 'localhost',
      DEMO_DRAIN_URL: `${API_URL}/internal/ingestion/drain`,
      CRON_SECRET: process.env.E2E_CRON_SECRET,
      DEMO_DRAIN_TIMEOUT_SECONDS: '120',
    },
  });
}
