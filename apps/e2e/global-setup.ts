import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { E2E_DATABASE_URL, E2E_OWNER_PASSWORD } from './support/env';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Runs once before all specs: drops and recreates the E2E database from the committed
 * migrations (`prisma migrate reset --force`), then seeds the Smile Care demo with the fake
 * AI provider. Every run therefore starts from the same known state, whatever the previous
 * run left behind.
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
}
