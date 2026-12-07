import { expect, test } from '../fixtures';
import { expectNoA11yViolations } from '../support/a11y';

import type { TestInfo } from '@playwright/test';

/**
 * The public live demo (DOC-24): `/[locale]/demo` embeds the real `widget.js` with the demo bot's
 * key. `globalSetup` creates that bot with `pnpm seed:demo` (its own workspace, allowed on
 * `localhost`) and drains the ingestion queue through the API's cron route, the same path
 * production uses — here with the fake AI. Nobody logs in: the page is public.
 */

type Locale = 'en' | 'ar';
const localeOf = (testInfo: TestInfo): Locale =>
  (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';

const TEXT_EN = {
  title: 'Gentle dental care in Maadi and Heliopolis',
  banner: 'About this demo',
  open: 'Open chat',
  source: 'Source',
};
const TEXT_AR: typeof TEXT_EN = {
  title: 'رعاية هادية لسنانك في المعادي ومصر الجديدة',
  banner: 'عن العرض التجريبي',
  open: 'فتح المحادثة',
  source: 'المصدر',
};
const textFor = (locale: Locale): typeof TEXT_EN => (locale === 'ar' ? TEXT_AR : TEXT_EN);

/** A suggested question of the demo bot (an FAQ entry, so the fake AI answers it too). */
const FRIDAY_QUESTION = 'Is the clinic open on Friday?';
/** Nothing in the clinic documents covers it, so the bot falls back (lead hand-off). */
const OUT_OF_SCOPE_AR = 'بتعملوا زراعة شعر؟';

test.describe('live demo', () => {
  test('answers a suggested question with its source on the public demo page @smoke', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    await page.goto(`/${locale}/demo`);

    await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible();
    await expect(page.getByRole('complementary', { name: t.banner })).toBeVisible();

    await page.getByRole('button', { name: t.open }).click();
    const panel = page.getByRole('dialog', { name: 'Smile Assistant' });
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: FRIDAY_QUESTION }).click();

    const answer = panel.locator('.msg.bot').filter({ hasText: 'faq.txt' });
    await expect(answer).toContainText(`${t.source}: faq.txt`);
    await expect(answer).toContainText('2:00 PM to 10:00 PM');
    await expect(answer).toHaveAttribute('dir', 'ltr');
  });

  test('falls back on an out-of-scope Arabic question and offers the email form', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await page.goto(`/${locale}/demo`);

    await page.getByRole('button', { name: textFor(locale).open }).click();
    const panel = page.getByRole('dialog', { name: 'Smile Assistant' });
    const input = panel.getByRole('textbox');
    await input.fill(OUT_OF_SCOPE_AR);
    await input.press('Enter');

    const fallback = panel.locator('.msg.bot').filter({ hasText: 'سيب إيميلك' });
    await expect(fallback).toHaveAttribute('dir', 'rtl');
    await expect(fallback.getByLabel('إيميلك')).toHaveAttribute('type', 'email');
    await expect(fallback.getByRole('button', { name: 'ابعت' })).toBeVisible();
  });

  test('is reachable from the landing page, mirrors in Arabic and passes axe', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await page.goto(`/${locale}`);
    await page
      .getByRole('link', { name: locale === 'ar' ? 'جرّب العرض الحي' : 'Live demo' })
      .click();

    await expect(page).toHaveURL(`/${locale}/demo`);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    const bubble = page.locator('#docubot-root .bubble');
    await expect(bubble).toBeVisible();
    const box = await bubble.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    if (locale === 'ar') {
      expect(box?.x ?? width).toBeLessThan(width / 2);
    } else {
      expect(box?.x ?? 0).toBeGreaterThan(width / 2);
    }
    await expectNoA11yViolations(page);
  });
});
