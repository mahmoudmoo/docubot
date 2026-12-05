import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { OnboardingPage } from '../pages/onboarding.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { TestInfo } from '@playwright/test';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

/** Signs a brand-new owner up through the UI; they land on step 1 of the wizard. */
async function signUp(auth: AuthPage, testInfo: TestInfo): Promise<void> {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  await auth.gotoSignup();
  await auth.signup({
    name: 'Wizard Owner',
    email: `wizard-${id}@e2e.example`,
    password: 'e2e-password-123',
  });
}

test.describe('onboarding wizard', () => {
  test('completing step 1 persists the data and a reload resumes on step 2', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(new AuthPage(page, locale), testInfo);
    const wizard = new OnboardingPage(page, locale);

    await expect(page).toHaveURL((url) => url.pathname === `/${locale}/onboarding`);
    await expect(wizard.heading).toHaveText(wizard.copy.businessTitle);
    await expect(wizard.pills).toHaveCount(4);
    await expect(wizard.pills.nth(0)).toHaveAttribute('aria-current', 'step');
    await expect(wizard.back).toBeDisabled();

    await wizard.name.fill('Smile Care Dental Clinic');
    await wizard.website.fill('https://SmileCare.example/en/about');
    await wizard.language.selectOption('AR');
    await wizard.next.click();

    await expect(wizard.heading).toHaveText(wizard.copy.documentsTitle);
    await expect(wizard.pills.nth(1)).toHaveAttribute('aria-current', 'step');

    // The step lives on the server: a reload resumes on step 2 ...
    await page.reload();
    await expect(wizard.heading).toHaveText(wizard.copy.documentsTitle);

    // ... and going back shows what was saved (website normalised to a hostname).
    await wizard.back.click();
    await expect(wizard.name).toHaveValue('Smile Care Dental Clinic');
    await expect(wizard.website).toHaveValue('smilecare.example');
    await expect(wizard.language).toHaveValue('AR');
  });

  test('invalid step 1 input shows translated messages and does not advance', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(new AuthPage(page, locale), testInfo);
    const wizard = new OnboardingPage(page, locale);

    await wizard.name.fill('A');
    await wizard.website.fill('not a domain');
    await wizard.next.click();

    await expect(page.getByText(wizard.copy.nameTooShort)).toBeVisible();
    await expect(page.getByText(wizard.copy.websiteInvalid)).toBeVisible();
    await expect(wizard.heading).toHaveText(wizard.copy.businessTitle);
  });

  test('the footer mirrors in RTL: Back at the start, Continue at the end', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await signUp(new AuthPage(page, locale), testInfo);
    const wizard = new OnboardingPage(page, locale);
    await expect(wizard.heading).toBeVisible();

    const back = await wizard.back.boundingBox();
    const next = await wizard.next.boundingBox();
    // Back is the first button in the DOM; the browser lays it out on the start side.
    const backX = back?.x ?? Number.NaN;
    const nextX = next?.x ?? Number.NaN;
    if (locale === 'ar') {
      expect(backX).toBeGreaterThan(nextX);
    } else {
      expect(backX).toBeLessThan(nextX);
    }
  });

  test(
    'has no serious or critical accessibility violations',
    { tag: '@smoke' },
    async ({ page }, testInfo) => {
      const locale = localeOf(testInfo);
      await signUp(new AuthPage(page, locale), testInfo);
      const wizard = new OnboardingPage(page, locale);
      await expect(wizard.heading).toBeVisible();

      await expectNoA11yViolations(page);
    },
  );
});
