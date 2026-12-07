import { expect, test } from '../fixtures';
import { DashboardPage } from '../pages/dashboard.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { AppLocale } from '../pages/auth.page';
import type { TestInfo } from '@playwright/test';

/**
 * The dashboard overview (DOC-21). Reading uses the seeded Smile Care demo (five conversations
 * in the last day); the top-question test signs up its own owner so the shared seeded
 * workspace is never changed.
 */

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

test.describe('dashboard overview', () => {
  test('the seeded owner sees non-zero stats, top questions and the unanswered item @smoke', async ({
    authenticatedPage: page,
  }, testInfo) => {
    const dashboard = new DashboardPage(page, localeOf(testInfo));
    await dashboard.goto();
    await expect(dashboard.heading).toHaveText(dashboard.copy.title);

    await expect(dashboard.cardValue(dashboard.copy.conversations)).toHaveText('5');
    await expect(dashboard.topQuestions.getByRole('listitem')).toHaveCount(5);
    await expect(dashboard.topQuestions).toContainText('بتقبلوا تأمين ميدنت؟');
    await expect(
      page.getByRole('listitem').filter({ hasText: dashboard.copy.leftEmail }),
    ).toContainText('بتعملوا زراعة شعر؟');
    await expectNoA11yViolations(page);

    await page.getByRole('link', { name: dashboard.copy.review }).click();
    await expect(page).toHaveURL(/\/conversations\?filter=unanswered/);
  });

  test('the 30 day toggle keeps the numbers', async ({ authenticatedPage: page }, testInfo) => {
    const dashboard = new DashboardPage(page, localeOf(testInfo));
    await dashboard.goto();

    await page.getByRole('button', { name: dashboard.copy.range30 }).click();

    await expect(page.getByRole('button', { name: dashboard.copy.range30 })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(dashboard.cardValue(dashboard.copy.conversations)).toHaveText('5');
  });

  test('the most asked question tops the list', async ({ page, api }, testInfo) => {
    const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
    const signup = await api.signup({
      name: 'Dashboard Owner',
      email: `dashboard-${id}@e2e.example`,
      password: 'e2e-password-123',
    });
    expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
    for (const message of ['الكشف بكام؟', 'الكشف بكام', 'Do you offer night appointments?']) {
      const asked = await api.request.post('/chat/playground', { data: { message } });
      expect(asked.ok(), `chat failed with HTTP ${asked.status()}`).toBe(true);
      await asked.text();
    }
    await page.context().addCookies((await api.request.storageState()).cookies);

    const dashboard = new DashboardPage(page, localeOf(testInfo));
    await dashboard.goto();

    const first = dashboard.topQuestions.getByRole('listitem').first();
    await expect(first).toContainText('الكشف بكام');
    await expect(first).toContainText('2');
    await expect(dashboard.cardValue(dashboard.copy.conversations)).toHaveText('3');
  });
});
