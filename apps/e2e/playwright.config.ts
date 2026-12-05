import { defineConfig, devices } from '@playwright/test';

const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:3000';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';
const isCI = Boolean(process.env.CI);

/**
 * Chromium only, one project per UI language. Both projects run every spec;
 * specs read `testInfo.project.name` when behaviour differs by locale.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['html', { open: 'never' }], ['github']] : [['list']],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'en', use: { ...devices['Desktop Chrome'], locale: 'en-US' } },
    { name: 'ar', use: { ...devices['Desktop Chrome'], locale: 'ar-EG' } },
  ],
  // Runs the production builds of the API and web app (`pnpm test:e2e` builds both first via Turborepo).
  webServer: [
    {
      command: 'pnpm --filter @docubot/api start',
      url: `${API_URL}/health`,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @docubot/web start',
      url: WEB_URL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
});
