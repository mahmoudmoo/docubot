import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { TestInfo } from '@playwright/test';

/** The chromium-ar project browses in Arabic, every other project in English. */
function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

/** Matches a page URL by path, ignoring host and query. */
function at(locale: AppLocale, path: string): (url: URL) => boolean {
  return (url) => url.pathname === `/${locale}${path}`;
}

/** A fresh, unique account per test so parallel workers and retries never collide. */
function newUser(testInfo: TestInfo) {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  return { name: 'E2E Owner', email: `owner-${id}@e2e.example`, password: 'e2e-password-123' };
}

test.describe('authentication', () => {
  test('sign up lands on onboarding; log out locks the protected pages', async ({
    page,
  }, testInfo) => {
    const auth = new AuthPage(page, localeOf(testInfo));
    await auth.gotoSignup();
    await expect(auth.heading).toHaveText(auth.copy.signupTitle);

    await auth.signup(newUser(testInfo));

    await expect(page).toHaveURL(at(auth.locale, '/onboarding'));
    await expect(page.getByRole('heading', { name: auth.copy.onboardingTitle })).toBeVisible();
    await expect(page.getByText('E2E Owner')).toBeVisible();

    // Session cookies are HttpOnly: page scripts cannot read them.
    const cookies = await page.context().cookies();
    const access = cookies.find((cookie) => cookie.name === 'access_token');
    expect(access).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(await page.evaluate(() => document.cookie)).not.toContain('access_token');

    await auth.logout();
    await expect(page).toHaveURL(at(auth.locale, '/login'));

    await page.goto(`/${auth.locale}/dashboard`);
    await expect(page).toHaveURL(at(auth.locale, '/login'));
    await page.goto(`/${auth.locale}/onboarding`);
    await expect(page).toHaveURL(at(auth.locale, '/login'));
  });

  test('log in as the onboarded owner lands on the dashboard', async ({
    page,
    seededWorkspace,
  }, testInfo) => {
    const auth = new AuthPage(page, localeOf(testInfo));
    await auth.gotoLogin();
    await expect(auth.heading).toHaveText(auth.copy.loginTitle);

    await auth.login(seededWorkspace.owner);

    await expect(page).toHaveURL(at(auth.locale, '/dashboard'));
    await expect(page.getByRole('heading', { name: auth.copy.dashboardTitle })).toBeVisible();
    await expect(page.getByText(seededWorkspace.owner.name)).toBeVisible();

    // Logged-in users are sent away from the guest pages.
    await page.goto(`/${auth.locale}/login`);
    await expect(page).toHaveURL(at(auth.locale, '/dashboard'));
  });

  test('a wrong password shows an error and stays on the login page', async ({
    page,
    seededWorkspace,
  }, testInfo) => {
    const auth = new AuthPage(page, localeOf(testInfo));
    await auth.gotoLogin();

    await auth.login({ email: seededWorkspace.owner.email, password: 'definitely-wrong' });

    await expect(auth.alert).toHaveText(auth.copy.invalidCredentials);
    await expect(page).toHaveURL(at(auth.locale, '/login'));
  });

  test('the password field has an accessible show/hide toggle', async ({ page }, testInfo) => {
    const auth = new AuthPage(page, localeOf(testInfo));
    await auth.gotoLogin();
    const password = page.getByLabel(auth.copy.password, { exact: true });
    await password.fill('peek-a-boo');

    await page.getByRole('button', { name: auth.copy.showPassword }).click();

    await expect(password).toHaveAttribute('type', 'text');
  });

  test('an authenticated session survives a reload', async ({ authenticatedPage }, testInfo) => {
    const locale = localeOf(testInfo);
    await authenticatedPage.goto(`/${locale}/dashboard`);
    await authenticatedPage.reload();

    await expect(authenticatedPage).toHaveURL(at(locale, '/dashboard'));
    await expect(authenticatedPage.getByText('Smile Care Owner')).toBeVisible();
  });
});

test.describe('auth pages accessibility', { tag: '@smoke' }, () => {
  for (const path of ['signup', 'login'] as const) {
    test(`/${path} has no serious or critical violations`, async ({ page }, testInfo) => {
      const auth = new AuthPage(page, localeOf(testInfo));
      await page.goto(`/${auth.locale}/${path}`);
      await expect(auth.heading).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        auth.locale === 'ar' ? 'rtl' : 'ltr',
      );

      await expectNoA11yViolations(page);
    });
  }
});
