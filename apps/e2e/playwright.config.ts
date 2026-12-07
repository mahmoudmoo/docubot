import { randomBytes } from 'node:crypto';

import { defineConfig, devices } from '@playwright/test';

import { API_URL, E2E_DATABASE_URL, HOST_SITE_URL, isCI, WEB_URL } from './support/env';

// Random per run, shared with globalSetup through the environment (same process): it lets the
// live-demo seed call the API's protected drain route (GET /internal/ingestion/drain).
process.env.E2E_CRON_SECRET ??= randomBytes(24).toString('hex');

/**
 * DocuBot E2E harness (see docs/testing.md).
 *
 * - `globalSetup` resets and seeds a dedicated E2E database before the run.
 * - `webServer` starts the production builds of the API (fake AI, E2E database) and the web
 *   app; `pnpm test:e2e` builds both first via Turborepo.
 * - Every spec runs in English and Arabic on desktop Chromium; specs tagged `@smoke` also run
 *   on a 375 px mobile viewport.
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : '50%',
  reporter: [['html', { open: 'never' }], isCI ? ['github'] : ['list']],
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium-en', use: { ...devices['Desktop Chrome'], locale: 'en-US' } },
    { name: 'chromium-ar', use: { ...devices['Desktop Chrome'], locale: 'ar-EG' } },
    {
      name: 'mobile',
      grep: /@smoke/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        locale: 'en-US',
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @docubot/api start',
      url: `${API_URL}/health`,
      reuseExistingServer: !isCI,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        API_PORT: new URL(API_URL).port || '4000',
        DATABASE_URL: E2E_DATABASE_URL,
        CORS_ORIGINS: WEB_URL,
        // Security/cost: tests never reach a real AI API.
        AI_PROVIDER: 'fake',
        LOG_LEVEL: 'warn',
        // Every browser of the run shares one IP; the production limit (5/min) would throttle
        // the suite itself. The limit is covered by the API integration tests instead.
        AUTH_RATE_LIMIT: '1000',
        // Random per run: the E2E database is throwaway and no secret is committed.
        JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
        CRON_SECRET: process.env.E2E_CRON_SECRET,
      },
    },
    {
      command: 'pnpm --filter @docubot/web start',
      url: WEB_URL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
      // The dev-only /[locale]/_ui UI kit page is a 404 in production unless this is set;
      // axe scans it against the production build.
      env: { ENABLE_UI_KIT: 'true' },
    },
    {
      // A stand-in customer website that embeds the widget (tests/widget.spec.ts).
      command: 'node support/host-site.mjs',
      url: `${HOST_SITE_URL}/health`,
      reuseExistingServer: !isCI,
      timeout: 30_000,
      env: {
        HOST_SITE_PORT: new URL(HOST_SITE_URL).port,
        WIDGET_SRC: `${WEB_URL}/widget.js`,
      },
    },
  ],
});
