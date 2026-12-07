import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { SettingsPage } from '../pages/settings.page';
import { expectNoA11yViolations } from '../support/a11y';
import { HOST_SITE_URL } from '../support/env';

import type { ApiClient } from '../support/api-client';
import type { Page, TestInfo } from '@playwright/test';

/**
 * Settings (DOC-22): answer behaviour, change password, delete workspace. Each test signs up
 * its own throwaway owner through the API (so it can change or delete it freely), then drives
 * the real UI. The seeded Smile Care owner is never touched.
 */

const OLD_PASSWORD = 'e2e-password-123';
const NEW_PASSWORD = 'e2e-brand-new-passphrase';
const WORKSPACE_NAME = 'Throwaway Clinic';
const OUT_OF_SCOPE_AR = 'بتعملوا زراعة شعر؟';

const localeOf = (testInfo: TestInfo): AppLocale =>
  (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';

/** A fresh owner with a named workspace, already signed in in the browser. */
async function signedInOwner(page: Page, api: ApiClient, testInfo: TestInfo) {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  // Throwaway credentials of a per-test account in the reset-per-run E2E database.
  const owner = { email: `settings-${id}@e2e.example`, password: OLD_PASSWORD };
  const signup = await api.signup({ name: 'Settings Owner', ...owner });
  expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
  expect((await api.updateWorkspace({ name: WORKSPACE_NAME })).ok()).toBe(true);
  const { cookies } = await api.request.storageState();
  await page.context().addCookies(cookies);
  return owner;
}

test.describe('settings', () => {
  test('shows the three cards and passes axe, including both dialogs', async ({
    page,
    api,
  }, testInfo) => {
    const owner = await signedInOwner(page, api, testInfo);
    const settings = new SettingsPage(page, localeOf(testInfo));
    await settings.goto();

    await expect(settings.heading).toHaveText(settings.copy.title);
    await expect(settings.name).toHaveValue(WORKSPACE_NAME);
    await expect(settings.email).toHaveValue(owner.email);
    await expect(settings.email).toHaveJSProperty('readOnly', true);
    await expect(settings.save).toBeDisabled();
    await expectNoA11yViolations(page);

    await page.getByRole('button', { name: settings.copy.changePassword }).click();
    await expect(settings.dialog).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: settings.copy.deleteWorkspace }).click();
    await expect(settings.dialog).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('"Say so only" makes the widget fallback skip the email form', async ({
    page,
    api,
  }, testInfo) => {
    await signedInOwner(page, api, testInfo);
    expect((await api.updateBot({ allowedDomains: ['localhost'] })).ok()).toBe(true);
    const { publicKey } = (await (await api.getBot()).json()) as { publicKey: string };
    const settings = new SettingsPage(page, localeOf(testInfo));
    await settings.goto();

    await settings.fallback.selectOption({ label: settings.copy.sayOnly });
    await settings.save.click();
    await expect(page.getByText(settings.copy.saved)).toBeVisible();
    await expect(settings.save).toBeDisabled();
    await page.reload();
    await expect(settings.fallback).toHaveValue('SAY_ONLY');

    await page.goto(`${HOST_SITE_URL}/?bot=${publicKey}&lang=en`);
    await page.getByRole('button', { name: 'Open chat' }).click();
    const panel = page.getByRole('dialog');
    await panel.getByPlaceholder('Type your question...').fill(OUT_OF_SCOPE_AR);
    await panel.getByPlaceholder('Type your question...').press('Enter');

    const reply = panel.locator('.msg.bot').filter({ hasText: 'مش لاقي المعلومة دي في ملفاتنا.' });
    await expect(reply).toBeVisible();
    // ASK_EMAIL would add the request and the form (widget.spec covers that mode).
    await expect(reply).not.toContainText('سيب إيميلك');
    await expect(panel.getByRole('textbox', { name: 'إيميلك' })).toHaveCount(0);
  });

  test('changes the password: a wrong current one is refused, then log out and log in with the new one', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const owner = await signedInOwner(page, api, testInfo);
    const settings = new SettingsPage(page, locale);
    await settings.goto();

    await settings.changePassword('not-my-password', NEW_PASSWORD);
    await expect(settings.dialog.getByText(settings.copy.wrongCurrent)).toBeVisible();
    // A wrong password is a form error, not an expired session.
    await expect(page).toHaveURL(/\/settings$/);

    await settings.dialog.getByLabel(settings.copy.current, { exact: true }).fill(owner.password);
    await settings.dialog.getByRole('button', { name: settings.copy.updatePassword }).click();
    await expect(page.getByText(settings.copy.passwordSaved)).toBeVisible();
    await expect(settings.dialog).toBeHidden();

    const auth = new AuthPage(page, locale);
    await auth.logout();
    await expect(page).toHaveURL((url) => url.pathname.endsWith('/login'));
    await auth.login({ email: owner.email, password: NEW_PASSWORD });
    // A brand-new owner has not finished onboarding, so login lands on the wizard.
    await expect(page).toHaveURL((url) => url.pathname.endsWith('/onboarding'));

    expect((await api.login(owner)).status()).toBe(401);
    expect((await api.login({ email: owner.email, password: NEW_PASSWORD })).ok()).toBe(true);
  });

  test('deletes the workspace only after typing its exact name, then login fails', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const owner = await signedInOwner(page, api, testInfo);
    const settings = new SettingsPage(page, locale);
    await settings.goto();

    await page.getByRole('button', { name: settings.copy.deleteWorkspace }).click();
    const confirm = settings.dialog.getByRole('button', { name: settings.copy.deleteConfirm });
    await expect(confirm).toBeDisabled();
    await settings.dialog.getByRole('textbox').fill(WORKSPACE_NAME.toLowerCase());
    await expect(confirm).toBeDisabled();
    await settings.dialog.getByRole('textbox').fill(WORKSPACE_NAME);
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(page).toHaveURL((url) => url.pathname.replace(/\/$/, '') === `/${locale}`);
    expect((await api.login(owner)).status()).toBe(401);
    // The session is gone: the dashboard sends the visitor to log in.
    await page.goto(`/${locale}/dashboard`);
    await expect(page).toHaveURL((url) => url.pathname.endsWith('/login'));
  });
});
