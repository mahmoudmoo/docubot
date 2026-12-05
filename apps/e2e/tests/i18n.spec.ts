import { expect, test } from '../fixtures';
import { expectNoA11yViolations } from '../support/a11y';

import type { Page } from '@playwright/test';

const htmlAttributes = async (page: Page) => ({
  lang: await page.locator('html').getAttribute('lang'),
  dir: await page.locator('html').getAttribute('dir'),
});

test.describe('first visit', () => {
  // A browser whose language we do not serve falls back to the default locale (Arabic).
  test.use({ locale: 'fr-FR' });

  test('redirects / to /ar and renders right-to-left', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/ar$/);
    expect(await htmlAttributes(page)).toEqual({ lang: 'ar', dir: 'rtl' });
  });
});

test.describe('language detection', () => {
  test.use({ locale: 'en-US' });

  test('follows Accept-Language on the first visit', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/en$/);
    expect(await htmlAttributes(page)).toEqual({ lang: 'en', dir: 'ltr' });
  });
});

test.describe('language switcher', () => {
  test.use({ locale: 'fr-FR' });

  test('switches to English, keeps the route and persists after reload', async ({ page }) => {
    await page.goto('/ar/_ui');
    await page.getByRole('button', { name: 'English' }).click();

    await expect(page).toHaveURL(/\/en\/_ui$/);
    expect(await htmlAttributes(page)).toEqual({ lang: 'en', dir: 'ltr' });

    await page.reload();
    await expect(page).toHaveURL(/\/en\/_ui$/);
    expect(await htmlAttributes(page)).toEqual({ lang: 'en', dir: 'ltr' });

    // The NEXT_LOCALE cookie now beats the default when visiting the bare root again.
    await page.goto('/');
    await expect(page).toHaveURL(/\/en$/);

    await page.getByRole('button', { name: 'العربية' }).click();
    await expect(page).toHaveURL(/\/ar$/);
    expect(await htmlAttributes(page)).toEqual({ lang: 'ar', dir: 'rtl' });
  });
});

test.describe('routing safety', () => {
  test('an unsupported locale or unknown page renders the localized 404', async ({ page }) => {
    const response = await page.goto('/en/does-not-exist');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});

test.describe('UI kit page', () => {
  for (const locale of ['ar', 'en'] as const) {
    test(`has no serious or critical accessibility violations (${locale})`, async ({ page }) => {
      await page.goto(`/${locale}/_ui`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      await expectNoA11yViolations(page);
    });
  }
});
