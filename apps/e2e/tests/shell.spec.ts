import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { SECTIONS, ShellPage } from '../pages/shell.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { TestInfo } from '@playwright/test';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

const isMobile = (testInfo: TestInfo) => testInfo.project.name === 'mobile';

test.describe('dashboard shell', () => {
  test('every sidebar item navigates (URL + heading) and is highlighted', async ({
    authenticatedPage: page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'the sidebar is a drawer on phones (see the mobile test)');
    const shell = new ShellPage(page, localeOf(testInfo));
    await shell.goto();

    await expect(shell.nav.getByRole('link')).toHaveText(SECTIONS.map((s) => shell.label(s)));
    for (const section of SECTIONS) {
      await shell.nav.getByRole('link', { name: shell.label(section), exact: true }).click();

      await expect(page).toHaveURL((url) => url.pathname === `/${shell.locale}${section.path}`);
      await expect(shell.heading).toHaveText(shell.label(section));
      await expect(shell.nav.locator('[aria-current="page"]')).toHaveText(shell.label(section));
    }
  });

  test('the sidebar sits at the inline start: left in English, right in Arabic', async ({
    authenticatedPage: page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop layout only');
    const shell = new ShellPage(page, localeOf(testInfo));
    await shell.goto();

    const sidebar = await shell.nav.boundingBox();
    const viewport = page.viewportSize();
    if (!sidebar || !viewport) throw new Error('sidebar or viewport is not available');
    const centre = sidebar.x + sidebar.width / 2;
    if (shell.locale === 'ar') expect(centre).toBeGreaterThan(viewport.width / 2);
    else expect(centre).toBeLessThan(viewport.width / 2);
  });

  test('a new owner sees the setup banner and logging out locks the shell', async ({
    page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop flow');
    const locale = localeOf(testInfo);
    const auth = new AuthPage(page, locale);
    const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
    await auth.gotoSignup();
    await auth.signup({
      name: 'Shell Owner',
      email: `shell-${id}@e2e.example`,
      password: 'e2e-password-123',
    });
    const shell = new ShellPage(page, locale);
    await expect(page).toHaveURL((url) => url.pathname === `/${locale}/onboarding`);

    await shell.goto();
    await expect(page.getByText(shell.copy.banner)).toBeVisible();
    await expect(shell.nav.locator('[aria-current="page"]')).toHaveCount(1);

    await page.getByRole('button', { name: shell.copy.logOut }).click();

    await expect(page).toHaveURL((url) => url.pathname === `/${locale}/login`);
    await shell.goto('/settings');
    await expect(page).toHaveURL((url) => url.pathname === `/${locale}/login`);
  });

  test('the onboarded owner has no setup banner and a demo link', async ({
    authenticatedPage: page,
  }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop flow');
    const shell = new ShellPage(page, localeOf(testInfo));
    await shell.goto();

    await expect(shell.heading).toBeVisible();
    await expect(page.getByText(shell.copy.banner)).toHaveCount(0);
    await expect(page.getByRole('link', { name: shell.copy.demo })).toHaveAttribute(
      'href',
      `/${shell.locale}/demo`,
    );
  });

  test(
    'the dashboard has no serious or critical a11y violations',
    { tag: '@smoke' },
    async ({ authenticatedPage: page }, testInfo) => {
      const shell = new ShellPage(page, localeOf(testInfo));
      await shell.goto();
      await expect(shell.heading).toBeVisible();

      await expectNoA11yViolations(page);
    },
  );

  test(
    'on a phone the menu button opens a drawer that Escape closes',
    { tag: '@smoke' },
    async ({ authenticatedPage: page }, testInfo) => {
      test.skip(!isMobile(testInfo), 'phone layout only');
      const shell = new ShellPage(page, 'en');
      await shell.goto();
      await expect(shell.nav).toBeHidden();

      const menu = page.getByRole('button', { name: shell.copy.openMenu });
      await menu.click();

      const drawer = page.getByRole('dialog');
      await expect(drawer.getByRole('navigation')).toBeVisible();
      await expectNoA11yViolations(page);

      await drawer.getByRole('link', { name: 'Settings', exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === '/en/settings');
      await expect(drawer).toBeHidden();

      await menu.click();
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(menu).toBeFocused();
    },
  );
});
