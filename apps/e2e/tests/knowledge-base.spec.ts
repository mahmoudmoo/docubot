import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { KnowledgeBasePage } from '../pages/knowledge-base.page';
import { OnboardingPage } from '../pages/onboarding.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { ApiClient } from '../support/api-client';
import type { Page, TestInfo } from '@playwright/test';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

function uniqueEmail(prefix: string, testInfo: TestInfo): string {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  return `${prefix}-${id}@e2e.example`;
}

/**
 * Logs the browser in as a brand-new owner with an empty knowledge base. Uploads mutate data, so
 * these specs never touch the shared seeded workspace.
 */
async function newOwner(page: Page, api: ApiClient, testInfo: TestInfo): Promise<void> {
  const response = await api.signup({
    name: 'Upload Owner',
    email: uniqueEmail('kb', testInfo),
    password: 'e2e-password-123',
  });
  expect(response.ok(), `signup failed with HTTP ${response.status()}`).toBe(true);
  const { cookies } = await api.request.storageState();
  await page.context().addCookies(cookies);
}

test.describe('knowledge base', () => {
  test('the owner uploads faq.txt and a PDF and both appear as Processing', async ({
    page,
    api,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await newOwner(page, api, testInfo);
    await kb.goto();

    await expect(kb.heading).toHaveText(kb.copy.title);
    await expect(page.getByText(kb.copy.empty)).toBeVisible();

    await kb.pickFixtures('faq.txt', 'english.pdf');

    await expect(kb.table).toBeVisible();
    await expect(kb.row('faq.txt')).toContainText(kb.copy.processing);
    await expect(kb.row('english.pdf')).toContainText(kb.copy.processing);
    await expect(kb.table.getByRole('row')).toHaveCount(3);

    // Stored on the server: still there after a reload.
    await page.reload();
    await expect(kb.row('faq.txt')).toBeVisible();
  });

  test('an unsupported or disguised file shows a translated error and is not stored', async ({
    page,
    api,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await newOwner(page, api, testInfo);
    await kb.goto();
    await expect(kb.dropzone).toBeVisible();

    // Rejected in the browser: wrong extension.
    await kb.fileInput.setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    });
    await expect(page.getByText(kb.copy.unsupported('logo.png'))).toBeVisible();

    // Rejected by the API: HTML disguised as a PDF (magic bytes do not match).
    await kb.fileInput.setInputFiles({
      name: 'prices.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('<html><script>alert(1)</script></html>'),
    });
    await expect(page.getByText(kb.copy.unsupported('prices.pdf'))).toBeVisible();
    await expect(page.getByText(kb.copy.empty)).toBeVisible();
  });

  test('the seeded knowledge base lists its documents as Ready', async ({
    authenticatedPage: page,
    seededWorkspace,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await kb.goto();

    for (const name of seededWorkspace.documents) {
      await expect(kb.row(name)).toContainText(kb.copy.ready);
    }
  });

  test(
    'has no serious or critical accessibility violations (table and empty state)',
    { tag: '@smoke' },
    async ({ page, api }, testInfo) => {
      const kb = new KnowledgeBasePage(page, localeOf(testInfo));
      await newOwner(page, api, testInfo);
      await kb.goto();
      await expect(kb.dropzone).toBeVisible();
      await expectNoA11yViolations(page);

      await kb.pickFixtures('faq.txt');
      await expect(kb.row('faq.txt')).toBeVisible();
      await expectNoA11yViolations(page);
    },
  );
});

test.describe('onboarding step 2', () => {
  test('uploading a document enables Continue', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const auth = new AuthPage(page, locale);
    await auth.gotoSignup();
    await auth.signup({
      name: 'Wizard Owner',
      email: uniqueEmail('step2', testInfo),
      password: 'e2e-password-123',
    });
    const wizard = new OnboardingPage(page, locale);
    await expect(wizard.heading).toHaveText(wizard.copy.businessTitle);
    await wizard.name.fill('Smile Care Dental Clinic');
    await wizard.website.fill('smilecare.example');
    await wizard.next.click();
    await expect(wizard.heading).toHaveText(wizard.copy.documentsTitle);
    await expect(wizard.next).toBeDisabled();

    const kb = new KnowledgeBasePage(page, locale);
    await kb.pickFixtures('faq.txt');

    const list = page.getByRole('list', {
      name: locale === 'ar' ? 'المستندات المرفوعة' : 'Uploaded documents',
    });
    await expect(list).toContainText('faq.txt');
    await expect(list).toContainText(kb.copy.processing);
    await expect(wizard.next).toBeEnabled();
    await expectNoA11yViolations(page);

    await wizard.next.click();
    await expect(wizard.pills.nth(2)).toHaveAttribute('aria-current', 'step');
  });
});
