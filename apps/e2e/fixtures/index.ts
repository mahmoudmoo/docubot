import { test as base, expect, type Page } from '@playwright/test';

import { ApiClient } from '../support/api-client';
import { API_URL, WEB_URL } from '../support/env';
import { SEEDED_WORKSPACE, type SeededWorkspace } from '../support/seed-data';

interface TestFixtures {
  /** API client with its own cookie jar, isolated per test. */
  api: ApiClient;
  /** A page whose browser context is already logged in as the seeded owner. */
  authenticatedPage: Page;
}

interface WorkerFixtures {
  /** The Smile Care demo data written by `globalSetup`. Read-only: don't mutate it in specs. */
  seededWorkspace: SeededWorkspace;
}

/**
 * The `test` every spec imports (instead of `@playwright/test`'s) to get DocuBot fixtures.
 * Add new fixtures here so every spec can use them.
 */
export const test = base.extend<TestFixtures, WorkerFixtures>({
  seededWorkspace: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires the fixtures argument.
    async ({}, use) => {
      await use(SEEDED_WORKSPACE);
    },
    { scope: 'worker' },
  ],

  api: async ({ playwright }, use) => {
    // The API's CSRF guard only accepts state-changing calls from the dashboard origin.
    const request = await playwright.request.newContext({
      baseURL: API_URL,
      extraHTTPHeaders: { Origin: WEB_URL },
    });
    await use(new ApiClient(request));
    await request.dispose();
  },

  authenticatedPage: async ({ page, api, seededWorkspace }, use) => {
    const { email, password } = seededWorkspace.owner;
    const response = await api.login({ email, password });
    expect(response.ok(), `login as ${email} failed with HTTP ${response.status()}`).toBe(true);

    // Cookies ignore ports, so the API's localhost cookies also apply to the web app (whose
    // /api proxy is where the browser sends them back).
    const { cookies } = await api.request.storageState();
    await page.context().addCookies(cookies);
    await use(page);
  },
});

export { expect };
