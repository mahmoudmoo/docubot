import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { BotSettingsPage } from '../pages/bot-settings.page';
import { OnboardingPage } from '../pages/onboarding.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { Page, TestInfo } from '@playwright/test';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

const TEAL = 'rgb(15, 118, 110)';
const PINK = 'rgb(190, 24, 93)';

/** Signs a brand-new owner up through the UI (each owner has a bot with the default settings). */
async function signUp(page: Page, testInfo: TestInfo): Promise<void> {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  const auth = new AuthPage(page, localeOf(testInfo));
  await auth.gotoSignup();
  await auth.signup({
    name: 'Bot Owner',
    email: `bot-${id}@e2e.example`,
    password: 'e2e-password-123',
  });
  await expect(page).toHaveURL((url) => url.pathname.endsWith('/onboarding'));
}

test.describe('bot settings', () => {
  test('Widget page: edits update the preview live and persist after saving', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(page, testInfo);
    const bot = new BotSettingsPage(page, locale);
    await bot.gotoWidget();

    await expect(bot.save).toBeDisabled();
    await bot.name.fill('Smile Assistant');
    await bot.welcome.fill('Line one\nLine two');
    await bot.swatch('teal').check();

    // The preview follows the unsaved form.
    await expect(bot.previewHeader).toHaveText('Smile Assistant');
    await expect(bot.previewHeader).toHaveCSS('background-color', TEAL);
    await expect(bot.preview.getByText('Line one')).toBeVisible();
    await expect(bot.preview.getByText('Line two')).toBeVisible();

    await bot.save.click();
    await expect(page.getByText(bot.copy.saved)).toBeVisible();
    await expect(bot.save).toBeDisabled();

    await page.reload();
    await expect(bot.name).toHaveValue('Smile Assistant');
    await expect(bot.welcome).toHaveValue('Line one\nLine two');
    await expect(bot.swatch('teal')).toBeChecked();
    await expect(bot.previewHeader).toHaveCSS('background-color', TEAL);
  });

  test('suggested questions, domains and a low-contrast colour on the Widget page', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(page, testInfo);
    const bot = new BotSettingsPage(page, locale);
    await bot.gotoWidget();

    await page.getByRole('button', { name: bot.copy.addQuestion }).click();
    await page
      .getByRole('textbox', { name: bot.copy.question1 })
      .fill('What are your opening hours?');
    await expect(bot.preview.getByRole('listitem')).toHaveText(['What are your opening hours?']);

    await bot.customColor.fill('#FFFF00');
    await expect(page.getByText(bot.copy.lowContrast, { exact: false })).toBeVisible();
    await bot.save.click();
    await expect(page.getByText(bot.copy.saved)).toBeHidden();

    await bot.customColor.fill('#1E3A8A');
    await bot.save.click();
    await expect(page.getByText(bot.copy.saved)).toBeVisible();
    await page.reload();
    await expect(bot.customColor).toHaveValue('#1E3A8A');
    await expect(bot.preview.getByRole('listitem')).toHaveText(['What are your opening hours?']);
  });

  test('leaving with unsaved changes asks for confirmation', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'the sidebar is a drawer on phones');
    const locale = localeOf(testInfo);
    await signUp(page, testInfo);
    const bot = new BotSettingsPage(page, locale);
    await bot.gotoWidget();

    await bot.name.fill('Unsaved name');
    await page.getByRole('navigation').getByRole('link').first().click();
    await expect(page.getByRole('dialog', { name: bot.copy.unsavedTitle })).toBeVisible();
    await page.getByRole('button', { name: bot.copy.stay }).click();
    await expect(page).toHaveURL((url) => url.pathname.endsWith('/widget'));
    await expect(bot.name).toHaveValue('Unsaved name');
  });

  test('onboarding step 3: Continue persists the settings', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(page, testInfo);
    const wizard = new OnboardingPage(page, locale);
    const bot = new BotSettingsPage(page, locale);

    await wizard.name.fill('Smile Care Dental Clinic');
    await wizard.website.fill('smilecare.example');
    await wizard.next.click();
    await expect(wizard.heading).toHaveText(wizard.copy.documentsTitle);
    await page.getByRole('button', { name: bot.copy.skip }).click();

    await expect(wizard.heading).toHaveText(bot.copy.botTitle);
    await bot.name.fill('Onboarding Bot');
    await bot.swatch('pink').check();
    await expect(bot.previewHeader).toHaveText('Onboarding Bot');
    await expect(bot.previewHeader).toHaveCSS('background-color', PINK);
    await wizard.next.click();
    await expect(wizard.pills.nth(3)).toHaveAttribute('aria-current', 'step');

    await bot.gotoWidget();
    await expect(bot.name).toHaveValue('Onboarding Bot');
    await expect(bot.swatch('pink')).toBeChecked();
  });

  test(
    'has no serious or critical accessibility violations',
    { tag: '@smoke' },
    async ({ page }, testInfo) => {
      const locale = localeOf(testInfo);
      await signUp(page, testInfo);
      const bot = new BotSettingsPage(page, locale);
      await bot.gotoWidget();
      await expect(bot.name).toBeVisible();

      await expectNoA11yViolations(page);
    },
  );
});
