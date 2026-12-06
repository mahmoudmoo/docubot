import { expect, test } from '../fixtures';
import { type AppLocale, AuthPage } from '../pages/auth.page';
import { KnowledgeBasePage } from '../pages/knowledge-base.page';
import { OnboardingPage } from '../pages/onboarding.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { ApiClient } from '../support/api-client';
import type { Page, TestInfo } from '@playwright/test';

/** A chunk count: digits (Latin or Arabic-Indic), not zero. */
const POSITIVE_NUMBER = /^[1-9١-٩][0-9٠-٩]*$/;

/**
 * Makes the fake AI provider fail the embedding (mirrors FAKE_EMBEDDING_FAILURE_MARKER in
 * apps/api/src/ai/fake-ai.provider.ts; the E2E API always runs AI_PROVIDER=fake).
 */
const FAKE_EMBEDDING_FAILURE_MARKER = '[fake-ai:fail-embedding]';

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
  test('the owner uploads faq.txt and a PDF and both turn Ready with a chunk count', async ({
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
    await expect(kb.table.getByRole('row')).toHaveCount(3);
    // Processed in the background right after the upload; the page polls until it is done.
    for (const name of ['faq.txt', 'english.pdf']) {
      await expect(kb.row(name)).toContainText(kb.copy.ready, { timeout: 20_000 });
      await expect(kb.chunkCell(name)).toHaveText(POSITIVE_NUMBER);
    }

    // Stored on the server: still there after a reload.
    await page.reload();
    await expect(kb.row('faq.txt')).toBeVisible();
  });

  test('a provider failure ends in Failed with the reason in a tooltip', async ({
    page,
    api,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await newOwner(page, api, testInfo);
    await kb.goto();
    await expect(kb.dropzone).toBeVisible();

    await kb.fileInput.setInputFiles({
      name: 'broken.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(`Prices for 2026. ${FAKE_EMBEDDING_FAILURE_MARKER}`),
    });

    const badge = kb.row('broken.txt').getByRole('button', { name: kb.copy.failed });
    await expect(badge).toBeVisible({ timeout: 20_000 });
    await badge.focus();
    await expect(page.getByRole('tooltip')).toHaveText(kb.copy.embeddingFailed);
    await expect(badge).toHaveAccessibleDescription(kb.copy.embeddingFailed);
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

test.describe('knowledge base: text, re-index and delete', () => {
  const QUESTION = 'Do you do teeth whitening?';

  test('adding an FAQ turns Ready, can be re-indexed, and is gone after delete + reload', async ({
    page,
    api,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await newOwner(page, api, testInfo);
    await kb.goto();
    await expect(page.getByText(kb.copy.empty)).toBeVisible();

    await kb.addFaq(QUESTION, 'Yes, professional whitening costs 800 EGP.');

    const name = `FAQ: ${QUESTION}`;
    await expect(kb.row(name)).toBeVisible();
    await expect(kb.row(name)).toContainText(kb.copy.ready, { timeout: 20_000 });
    await expect(kb.chunkCell(name)).toHaveText(POSITIVE_NUMBER);
    // The form closed and was reset.
    await expect(page.getByLabel(kb.copy.question)).toHaveCount(0);

    await kb.action(name, 'reindex').click();
    await expect(kb.row(name)).toContainText(kb.copy.ready, { timeout: 20_000 });

    await kb.action(name, 'delete').click();
    await page.getByRole('dialog').getByRole('button', { name: kb.copy.delete }).click();
    await expect(kb.row(name)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(kb.copy.empty)).toBeVisible();
  });

  test(
    'has no serious or critical accessibility violations (form open, confirm dialog open)',
    { tag: '@smoke' },
    async ({ page, api }, testInfo) => {
      const kb = new KnowledgeBasePage(page, localeOf(testInfo));
      await newOwner(page, api, testInfo);
      await kb.goto();
      await kb.addFaq(QUESTION, 'Yes, from 800 EGP.');
      await expect(kb.row(QUESTION)).toContainText(kb.copy.ready, { timeout: 20_000 });

      await kb.addTextButton.click();
      await expectNoA11yViolations(page);
      await kb.addTextButton.click();

      await kb.action(QUESTION, 'delete').click();
      await expect(page.getByRole('dialog')).toBeVisible();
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
    // Processing, or already Ready: ingestion starts right after the upload.
    await expect(list).toContainText(kb.copy.processingOrReady);
    await expect(wizard.next).toBeEnabled();
    await expectNoA11yViolations(page);

    await wizard.next.click();
    await expect(wizard.pills.nth(2)).toHaveAttribute('aria-current', 'step');
  });
});

test.describe('knowledge base: topic-focused chunks and re-index all (DOC-27)', () => {
  /** The shape of the owner's production file: four EN sections, then the same in Arabic. */
  const CLINIC = {
    title: 'smile-care-test',
    text: [
      'Opening hours\nSaturday to Thursday from 10 AM to 10 PM. Friday from 2 PM to 10 PM.',
      'Location\n15 Abbas El Akkad Street, Nasr City, Cairo, second floor.',
      'Prices\nCheck-up: 300 EGP. Scaling and polishing: 500 EGP. Teeth whitening: 2,000 EGP.',
      'Booking\nBook by phone or WhatsApp on 0100 000 0000, or through the chat on our website.',
      'مواعيد العمل\nمن السبت للخميس من 10 الصبح لـ 10 بالليل، والجمعة من 2 الضهر لـ 10 بالليل.',
      'العنوان\n15 شارع عباس العقاد، مدينة نصر، القاهرة، الدور التاني.',
      'الأسعار\nالكشف بـ 300 جنيه، والتنظيف بـ 500 جنيه، وتبييض الأسنان بـ 2000 جنيه.',
      'الحجز\nاحجز بالتليفون أو واتساب على 0100 000 0000 أو من الشات على موقعنا.',
    ].join('\n\n'),
  };
  /** One chunk per section and language (Latin or Arabic-Indic digits). */
  const EIGHT = /^(8|٨)$/;

  test('a short bilingual file becomes one chunk per section, and Re-index all reprocesses it', async ({
    page,
    api,
  }, testInfo) => {
    const kb = new KnowledgeBasePage(page, localeOf(testInfo));
    await newOwner(page, api, testInfo);
    const created = await api.createTextDocument(CLINIC);
    expect(created.ok(), `adding the source failed with HTTP ${created.status()}`).toBe(true);
    await kb.goto();

    await expect(kb.row(CLINIC.title)).toContainText(kb.copy.ready, { timeout: 20_000 });
    await expect(kb.chunkCell(CLINIC.title)).toHaveText(EIGHT);

    await kb.reindexAllButton.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expectNoA11yViolations(page);
    await dialog.getByRole('button', { name: kb.copy.reindexAll }).click();

    await expect(page.getByText(kb.copy.reindexAllStarted)).toBeVisible();
    await expect(kb.row(CLINIC.title)).toContainText(kb.copy.ready, { timeout: 20_000 });
    await expect(kb.chunkCell(CLINIC.title)).toHaveText(EIGHT);
  });
});
