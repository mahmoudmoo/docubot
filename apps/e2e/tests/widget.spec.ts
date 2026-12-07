import { expect, test } from '../fixtures';
import { AuthPage } from '../pages/auth.page';
import { expectNoA11yViolations } from '../support/a11y';
import { BLOCKED_HOST_SITE_URL, HOST_SITE_URL } from '../support/env';

import type { ApiClient } from '../support/api-client';
import type { Page, TestInfo } from '@playwright/test';

/**
 * The embeddable widget (DOC-17) on a customer's page. The "customer site" is a plain HTML page
 * with the install snippet (support/host-site.mjs): reached as `localhost` it is in the bot's
 * allowed domains, as `127.0.0.1` it is not. The page embeds the real `widget.js` the web app
 * serves, which talks to the real API through the web app's `/api` proxy (fake AI).
 */

const ALLOWED_SITE = HOST_SITE_URL;
const BLOCKED_SITE = BLOCKED_HOST_SITE_URL;
const AR_QUESTION = 'الكشف بكام؟';
const EN_QUESTION = 'What are your opening hours?';
/** Nothing in SOURCES covers it, so the fake AI falls back (DOC-18 lead hand-off). */
const OUT_OF_SCOPE_AR = 'بتعملوا زراعة شعر؟';
const SOURCES = [
  { title: 'prices-2026.pdf', text: `${AR_QUESTION} الكشف بـ 300 جنيه.` },
  { title: 'clinic-hours.md', text: `${EN_QUESTION} We are open 9 to 5, Saturday to Thursday.` },
];

type Locale = 'en' | 'ar';
const localeOf = (testInfo: TestInfo): Locale =>
  (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';

const TEXT_EN = {
  open: 'Open chat',
  close: 'Close chat',
  placeholder: 'Type your question...',
  source: 'Source',
};
const TEXT_AR: typeof TEXT_EN = {
  open: 'فتح المحادثة',
  close: 'إغلاق المحادثة',
  placeholder: 'اكتب سؤالك...',
  source: 'المصدر',
};
const textFor = (locale: Locale) => (locale === 'ar' ? TEXT_AR : TEXT_EN);

interface EmbeddableBot {
  key: string;
  owner: { email: string; password: string };
}

/** A fresh owner whose bot knows the two sources and allows `localhost`; returns its key. */
async function embeddableBot(api: ApiClient, testInfo: TestInfo): Promise<EmbeddableBot> {
  const id = `${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}`;
  // Throwaway credentials of a per-test account in the reset-per-run E2E database.
  const owner = { email: `widget-${id}@e2e.example`, password: 'e2e-password-123' };
  const signup = await api.signup({ name: 'Widget Owner', ...owner });
  expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
  for (const source of SOURCES) {
    expect((await api.createTextDocument(source)).ok()).toBe(true);
  }
  await expect
    .poll(
      async () => {
        const documents = (await (await api.listDocuments()).json()) as { status: string }[];
        return documents.map((document) => document.status);
      },
      { timeout: 30_000 },
    )
    .toEqual(['READY', 'READY']);
  const updated = await api.updateBot({
    name: 'Smile Assistant',
    suggestedQuestions: [AR_QUESTION, EN_QUESTION],
    allowedDomains: ['localhost'],
  });
  expect(updated.ok(), `PATCH /bot failed with HTTP ${updated.status()}`).toBe(true);
  const { publicKey } = (await (await api.getBot()).json()) as { publicKey: string };
  return { key: publicKey, owner };
}

/** Opens the customer page, embedding the given bot, in the test's language. */
async function openCustomerSite(page: Page, origin: string, botKey: string, locale: Locale) {
  await page.goto(`${origin}/?bot=${botKey}&lang=${locale}`);
}

test.describe('embeddable widget', () => {
  test('answers a suggested Arabic question and a typed English one with sources @smoke', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    const { key } = await embeddableBot(api, testInfo);
    await openCustomerSite(page, ALLOWED_SITE, key, locale);

    const bubble = page.getByRole('button', { name: t.open });
    await bubble.click();
    const panel = page.getByRole('dialog', { name: 'Smile Assistant' });
    await expect(panel).toBeVisible();
    await expect(panel.getByPlaceholder(t.placeholder)).toBeFocused();

    await panel.getByRole('button', { name: AR_QUESTION }).click();
    const arabic = panel.locator('.msg.bot').filter({ hasText: /الكشف بـ .300. جنيه/ });
    await expect(arabic).toHaveAttribute('dir', 'rtl');
    await expect(arabic).toContainText(`${t.source}: prices-2026.pdf`);
    // Suggested questions disappear after the first message.
    await expect(panel.getByRole('button', { name: EN_QUESTION })).toBeHidden();

    await panel.getByPlaceholder(t.placeholder).fill(EN_QUESTION);
    await panel.getByPlaceholder(t.placeholder).press('Enter');
    const english = panel.locator('.msg.bot').filter({ hasText: 'We are open 9 to 5' });
    await expect(english).toHaveAttribute('dir', 'ltr');
    await expect(english).toContainText(`${t.source}: clinic-hours.md`);

    await english
      .getByRole('button', { name: locale === 'ar' ? 'مفيدة' : 'Helpful', exact: true })
      .click();
    await expect(
      english.getByRole('button', { name: locale === 'ar' ? 'مفيدة' : 'Helpful', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.getByRole('button', { name: t.open })).toBeFocused();
  });

  test('is isolated from the page CSS, sits at the bottom end corner and passes axe', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const { key } = await embeddableBot(api, testInfo);
    await openCustomerSite(page, ALLOWED_SITE, key, locale);

    await page.getByRole('button', { name: textFor(locale).open }).click();
    // Its label flips to "Close chat" while open; the element is the same.
    const bubble = page.locator('#docubot-root .bubble');
    const title = page.getByRole('heading', { name: 'Smile Assistant' });
    await expect(title).toBeVisible();
    // The page forces red serif text on `*`; the widget keeps its own colours and fonts.
    await expect(title).not.toHaveCSS('color', 'rgb(255, 0, 0)');
    await expect(title).not.toHaveCSS('font-family', 'serif');

    const box = await bubble.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(box).not.toBeNull();
    if (locale === 'ar') {
      expect(box?.x ?? width).toBeLessThan(width / 2);
    } else {
      expect(box?.x ?? 0).toBeGreaterThan(width / 2);
    }

    // The host page itself is a bare fixture; only the widget is ours to check.
    // Axe measures contrast from computed colours: let the panel's fade-in finish first.
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await expectNoA11yViolations(page, { exclude: ['main'] });
  });

  test('does not render on a site outside the allowed domains (403)', async ({
    page,
    api,
  }, testInfo) => {
    const { key } = await embeddableBot(api, testInfo);
    // The API answers 403 without CORS headers, so the browser reports a failed request and the
    // page cannot even read the status; the same request made directly shows the 403.
    const blocked = page.waitForEvent('requestfailed', (request) =>
      request.url().endsWith(`/public/bots/${key}/config`),
    );

    await openCustomerSite(page, BLOCKED_SITE, key, localeOf(testInfo));

    const request = await blocked;
    const direct = await page.request.get(request.url(), { headers: { Origin: BLOCKED_SITE } });
    expect(direct.status()).toBe(403);
    expect(await direct.json()).toMatchObject({ error: { code: 'ORIGIN_NOT_ALLOWED' } });
    await expect(page.locator('#docubot-root')).toHaveCount(0);
    await expect(page.getByRole('button', { name: textFor(localeOf(testInfo)).open })).toHaveCount(
      0,
    );
  });

  test('captures the visitor email on an unanswered Arabic question for the owner', async ({
    page,
    api,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    const { key, owner } = await embeddableBot(api, testInfo);
    await openCustomerSite(page, ALLOWED_SITE, key, locale);

    await page.getByRole('button', { name: t.open }).click();
    const panel = page.getByRole('dialog', { name: 'Smile Assistant' });
    await panel.getByPlaceholder(t.placeholder).fill(OUT_OF_SCOPE_AR);
    await panel.getByPlaceholder(t.placeholder).press('Enter');

    // The fallback is Arabic, so its form is too — even in the English widget.
    const fallback = panel.locator('.msg.bot').filter({ hasText: 'سيب إيميلك' });
    await expect(fallback).toHaveAttribute('dir', 'rtl');
    const email = fallback.getByLabel('إيميلك');
    await expect(email).toHaveAttribute('type', 'email');
    await expect(email).toHaveAttribute('dir', 'ltr');

    await fallback.getByRole('button', { name: 'ابعت' }).click();
    await expect(fallback.getByText('اكتب إيميل صحيح.')).toBeVisible();

    await email.fill('visitor@example.com');
    await fallback.getByRole('button', { name: 'ابعت' }).click();
    await expect(fallback.getByRole('status')).toHaveText('تمام! الفريق هيتواصل معاك.');
    await expect(fallback.getByLabel('إيميلك')).toHaveCount(0);
    await expectNoA11yViolations(page, { exclude: ['main'] });

    // The owner logs in and finds the lead among the unanswered conversations. The list page
    // itself is DOC-20; until then this reads the API it will render, with the owner's session.
    const auth = new AuthPage(page, locale);
    await auth.gotoLogin();
    await auth.login(owner);
    await expect(page).not.toHaveURL(/\/login/);
    const list = await page.request.get('/api/conversations?filter=unanswered');
    expect(list.ok()).toBe(true);
    const { items } = (await list.json()) as {
      items: { id: string; firstQuestion: string; leadEmail: string | null; status: string }[];
    };
    expect(items).toEqual([
      expect.objectContaining({
        firstQuestion: OUT_OF_SCOPE_AR,
        status: 'UNANSWERED',
        leadEmail: 'visitor@example.com',
      }),
    ]);
    const detail = await page.request.get(`/api/conversations/${items[0]?.id ?? ''}`);
    expect(await detail.json()).toMatchObject({ leadEmail: 'visitor@example.com' });
  });
});
