import { expect, test } from '../fixtures';
import { ConversationsPage } from '../pages/conversations.page';
import { KnowledgeBasePage } from '../pages/knowledge-base.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { AppLocale } from '../pages/auth.page';
import type { Page, TestInfo } from '@playwright/test';

/**
 * The Conversations journey (DOC-20). Reading uses the seeded Smile Care demo (#1038-#1042);
 * the "Add answer" test signs up its own owner and lets the playground produce an unanswered
 * conversation, so the shared seeded workspace is never changed.
 */

function localeOf(testInfo: TestInfo): AppLocale {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

/**
 * Next re-inserts the <title> (streamed metadata) after a client-side navigation such as a
 * search-param change, so axe can catch the page for an instant without one. Retry until the
 * page has settled; a genuine violation still fails once the retries run out.
 */
async function expectAccessible(page: Page): Promise<void> {
  await expect(async () => {
    await expectNoA11yViolations(page);
  }).toPass({ timeout: 10_000 });
}

test.describe('conversations', () => {
  test('Unanswered shows #1040 with the visitor email as a mailto link @smoke', async ({
    authenticatedPage: page,
  }, testInfo) => {
    const conversations = new ConversationsPage(page, localeOf(testInfo));
    await conversations.goto();
    await expect(conversations.heading).toHaveText(conversations.copy.title);

    await conversations.filter('unanswered').click();

    await expect(page).toHaveURL(/filter=unanswered/);
    await expect(conversations.list.getByRole('listitem').filter({ hasText: '#' })).toHaveCount(1);
    await expect(conversations.row('#1040')).toBeVisible();
    await conversations.row('#1040').click();
    await expect(conversations.leadNote).toContainText(conversations.copy.leadNote);
    await expect(conversations.leadNote.getByRole('link')).toHaveAttribute(
      'href',
      'mailto:visitor@example.com',
    );
    await expect(conversations.leadNote).toContainText('visitor@example.com');
    await expectAccessible(page);
  });

  test('#1042 reads right-to-left inside the English UI, and the URL keeps the selection', async ({
    authenticatedPage: page,
  }, testInfo) => {
    const conversations = new ConversationsPage(page, localeOf(testInfo));
    await conversations.goto();

    await conversations.row('#1041').click();
    await expect(page).toHaveURL(/c=/);
    await conversations.row('#1042').click();

    await expect(page.getByRole('heading', { level: 2, name: /#1042/ })).toBeVisible();
    const question = conversations.messages.first().locator('[dir]').first();
    await expect(question).toHaveAttribute('dir', 'rtl');
    await expect(question).toContainText('بتقبلوا تأمين ميدنت؟');
    await expect(conversations.messages.last().getByTestId('message-source')).toContainText(
      'insurance-partners.pdf',
    );

    // Back returns to the previously selected conversation; the URL is shareable (reload).
    await page.goBack();
    await expect(page).toHaveURL(/c=/);
    await expect(page.getByRole('heading', { level: 2, name: /#1041/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: /#1041/ })).toBeVisible();
    await expectAccessible(page);
  });

  test('Add answer to knowledge base creates an FAQ that becomes Ready', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
    const signup = await api.signup({
      name: 'Conversations Owner',
      email: `conversations-${id}@e2e.example`,
      password: 'e2e-password-123',
    });
    expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
    // An empty knowledge base cannot answer, so this conversation ends UNANSWERED.
    const question = 'Do you offer night appointments?';
    const asked = await api.request.post('/chat/playground', { data: { message: question } });
    expect(asked.ok(), `chat failed with HTTP ${asked.status()}`).toBe(true);
    await asked.text();
    await page.context().addCookies((await api.request.storageState()).cookies);

    const conversations = new ConversationsPage(page, locale);
    await conversations.goto('?filter=unanswered');
    await conversations.row(question).click();
    await page.getByRole('button', { name: conversations.copy.addAnswer }).click();

    const dialog = page.getByRole('dialog', { name: conversations.copy.dialog });
    await expect(dialog.getByLabel(conversations.copy.question)).toHaveValue(question);
    await expectAccessible(page);
    await dialog.getByLabel(conversations.copy.answer).fill('Yes, until 9 pm on weekdays.');
    await dialog.getByRole('button', { name: conversations.copy.save }).click();
    await expect(dialog).toBeHidden();

    const kb = new KnowledgeBasePage(page, locale);
    await kb.goto();
    await expect(kb.row(question)).toContainText(kb.copy.ready, { timeout: 30_000 });
  });
});
