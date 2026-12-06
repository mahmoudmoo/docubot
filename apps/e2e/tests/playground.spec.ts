import { expect, test } from '../fixtures';
import { PlaygroundPage } from '../pages/playground.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { AppLocale } from '../pages/auth.page';
import type { ApiClient } from '../support/api-client';
import type { Page, TestInfo } from '@playwright/test';

/**
 * The Playground journey (DOC-14) against the fake AI. Each test signs up a fresh owner and adds
 * one short source: chatting writes conversations, so the shared seeded workspace stays
 * untouched, and the fake embeddings score long seeded chunks below the 0.60 threshold.
 */

const PRICES = {
  title: 'prices-2026.pdf',
  text: 'How much is a check-up? A check-up costs 300 EGP.',
};
const PRICE_QUESTION = 'How much is a check-up?';
const OUT_OF_SCOPE_AR = 'بتعملوا زراعة شعر؟';
const FALLBACK_AR = 'مش لاقي المعلومة دي في ملفاتنا.';

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

/** A new owner whose knowledge base holds the ready prices source; the browser is logged in. */
async function ownerWithPrices(page: Page, api: ApiClient, testInfo: TestInfo): Promise<void> {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  const signup = await api.signup({
    name: 'Playground Owner',
    email: `playground-${id}@e2e.example`,
    password: 'e2e-password-123',
  });
  expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
  const created = await api.createTextDocument(PRICES);
  expect(created.ok(), `adding the source failed with HTTP ${created.status()}`).toBe(true);
  await expect
    .poll(
      async () => {
        const documents = (await (await api.listDocuments()).json()) as { status: string }[];
        return documents.map((document) => document.status);
      },
      { timeout: 30_000 },
    )
    .toEqual(['READY']);
  await page.context().addCookies((await api.request.storageState()).cookies);
}

test.describe('playground', () => {
  test('answers a price question with its source and a score above the threshold @smoke', async ({
    page,
    api,
  }, testInfo) => {
    await ownerWithPrices(page, api, testInfo);
    const playground = new PlaygroundPage(page, localeOf(testInfo));
    await playground.goto();

    const answer = await playground.ask(PRICE_QUESTION);

    await expect(answer).toContainText('300');
    await expect(answer.getByTestId('message-source')).toHaveText('Source: prices-2026.pdf');
    await expect(answer.locator('[dir]').first()).toHaveAttribute('dir', 'ltr');
    await expect(playground.chunks.first()).toContainText('prices-2026.pdf');
    const [best] = await playground.scores();
    expect(best?.score).toBeGreaterThanOrEqual(0.6);
    expect(best).toMatchObject({ above: true, amber: false });

    // Narrow screens stack the retrieval panel under the chat.
    const viewport = page.viewportSize();
    if (viewport && viewport.width < 1024) {
      const chat = await playground.chat.boundingBox();
      const panel = await playground.retrieval.boundingBox();
      expect(panel?.y ?? 0).toBeGreaterThan((chat?.y ?? 0) + (chat?.height ?? 0) - 1);
    }

    await expectNoA11yViolations(page);
  });

  test('falls back honestly in Arabic, with the best score in amber', async ({
    page,
    api,
  }, testInfo) => {
    await ownerWithPrices(page, api, testInfo);
    const playground = new PlaygroundPage(page, localeOf(testInfo));
    await playground.goto();

    const answer = await playground.ask(OUT_OF_SCOPE_AR);

    await expect(answer).toContainText(FALLBACK_AR);
    await expect(answer.locator('[dir]').first()).toHaveAttribute('dir', 'rtl');
    await expect(answer.getByTestId('message-source')).toHaveCount(0);
    const [best] = await playground.scores();
    expect(best?.score).toBeLessThan(0.6);
    expect(best).toMatchObject({ above: false, amber: true });

    await expectNoA11yViolations(page);
  });

  test('keeps a thumbs-up after a reload, and Clear chat starts over', async ({
    page,
    api,
  }, testInfo) => {
    await ownerWithPrices(page, api, testInfo);
    const playground = new PlaygroundPage(page, localeOf(testInfo));
    await playground.goto();
    await playground.ask(PRICE_QUESTION);

    const helpful = page.getByRole('button', { name: playground.copy.helpful });
    const saved = page.waitForResponse(
      (response) => response.url().includes('/feedback') && response.request().method() === 'PATCH',
    );
    await helpful.click();
    expect((await saved).ok()).toBe(true);
    await expect(helpful).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(playground.messages).toHaveCount(2);
    await expect(helpful).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: playground.copy.clear }).click();
    await expect(playground.messages).toHaveCount(0);
    await page.reload();
    await expect(playground.input).toBeEnabled();
    await expect(playground.messages).toHaveCount(0);
  });
});
