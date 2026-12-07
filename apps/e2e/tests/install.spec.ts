import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { OnboardingPage } from '../pages/onboarding.page';
import { ShellPage } from '../pages/shell.page';
import { WEB_URL } from '../support/env';

import type { Page, TestInfo } from '@playwright/test';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

async function signUp(page: Page, testInfo: TestInfo): Promise<void> {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  const auth = new AuthPage(page, localeOf(testInfo));
  await auth.gotoSignup();
  await auth.signup({
    name: 'Install Owner',
    email: `install-${id}@e2e.example`,
    password: 'e2e-password-123',
  });
  await expect(page).toHaveURL((url) => url.pathname.endsWith('/onboarding'));
}

const SNIPPET = /^<script src="[^"]+\/widget\.js" data-bot="bot_[A-Za-z0-9]+" async><\/script>$/;

test.describe('install code', () => {
  test('onboarding steps 1-4: copy the snippet, finish, land on a dashboard with no setup banner', async ({
    page,
    context,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB_URL });
    await signUp(page, testInfo);
    const wizard = new OnboardingPage(page, locale);
    const shell = new ShellPage(page, locale);

    // 1 business
    await wizard.name.fill('Smile Care Dental Clinic');
    await wizard.website.fill('smilecare.example');
    await wizard.next.click();
    // 2 documents
    await expect(wizard.heading).toHaveText(wizard.copy.documentsTitle);
    await page.getByRole('button', { name: wizard.copy.skip }).click();
    // 3 bot
    await wizard.next.click();
    // 4 install
    await expect(wizard.heading).toHaveText(wizard.copy.installTitle);
    await expect(wizard.pills.nth(3)).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('link', { name: wizard.copy.playground })).toBeVisible();

    const code = page.locator('code');
    await expect(code).toHaveText(SNIPPET);
    await expect(code).toContainText(`src="${WEB_URL}/widget.js"`);
    await expect(code.locator('xpath=ancestor::*[@dir][1]')).toHaveAttribute('dir', 'ltr');

    await page.getByRole('button', { name: wizard.copy.copyCode }).click();
    await expect(page.getByRole('button', { name: wizard.copy.copied })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(await code.innerText());
    expect(copied).toMatch(SNIPPET);

    await page.getByRole('button', { name: wizard.copy.finish }).click();
    await expect(page).toHaveURL((url) => url.pathname === `/${locale}/dashboard`);
    await expect(shell.heading).toBeVisible();
    await expect(page.getByText(shell.copy.banner)).toHaveCount(0);

    // A reload keeps it finished.
    await page.reload();
    await expect(shell.heading).toBeVisible();
    await expect(page.getByText(shell.copy.banner)).toHaveCount(0);
  });

  test('Widget page: rotating the key replaces the snippet only after confirming', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(page, testInfo);
    const wizard = new OnboardingPage(page, locale);
    await page.goto(`/${locale}/widget`);

    const code = page.locator('code');
    await expect(code).toHaveText(SNIPPET);
    const before = await code.innerText();

    await page.getByRole('button', { name: wizard.copy.rotate }).click();
    const dialog = page.getByRole('dialog', { name: wizard.copy.rotateTitle });
    await expect(dialog).toBeVisible();
    await expect(code).toHaveText(before);

    await dialog.getByRole('button', { name: wizard.copy.rotateConfirm }).click();
    await expect(dialog).toBeHidden();
    await expect(code).not.toHaveText(before);
    await expect(code).toHaveText(SNIPPET);
  });
});
