import { expect, test } from '../fixtures';
import { HomePage } from '../pages/home.page';
import { expectNoA11yViolations } from '../support/a11y';

import type { TestInfo } from '@playwright/test';

/** The public landing page (DOC-23): statically generated, bilingual, SEO-ready. */

type Locale = 'en' | 'ar';
const localeOf = (testInfo: TestInfo): Locale =>
  (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';

const TEXT_EN = {
  title: 'DocuBot — AI customer support from your documents, in Arabic & English',
  h1: 'Turn your documents into a support assistant that answers customers 24/7.',
  how: 'How it works',
  cases: 'Built for businesses with repeated questions',
  signup: 'Create your bot — free',
  demo: 'Try it on a demo clinic',
  headerDemo: 'Live demo',
  login: 'Log in',
  startFree: 'Start free',
  switchTo: 'العربية',
  footer: 'DocuBot — a portfolio project by Mahmoud Ashraf',
};
const TEXT_AR: typeof TEXT_EN = {
  title: 'DocuBot — دعم عملاء بالذكاء الاصطناعي من ملفاتك، بالعربي والإنجليزي',
  h1: 'حوّل ملفات شركتك لمساعد خدمة عملاء بيرد على عملائك 24 ساعة.',
  how: 'بيشتغل إزاي',
  cases: 'معمول لأي بيزنس عنده أسئلة بتتكرر',
  signup: 'اعمل البوت بتاعك مجانًا',
  demo: 'جرّب على عيادة تجريبية',
  headerDemo: 'جرّب الديمو',
  login: 'تسجيل الدخول',
  startFree: 'ابدأ مجانًا',
  switchTo: 'English',
  footer: 'DocuBot — مشروع ضمن أعمال محمود أشرف',
};
const textFor = (locale: Locale): typeof TEXT_EN => (locale === 'ar' ? TEXT_AR : TEXT_EN);

test.describe('landing page', () => {
  test('renders every section with the localized title @smoke', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    const home = new HomePage(page);
    await home.goto(locale);

    await expect(page).toHaveTitle(t.title);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await expect(home.heading).toHaveText(t.h1);
    await expect(home.main.getByRole('heading', { level: 2, name: t.how })).toBeVisible();
    await expect(home.main.getByRole('heading', { level: 2, name: t.cases })).toBeVisible();
    await expect(home.main.getByRole('heading', { level: 3 })).toHaveCount(9);
    await expect(home.main.getByRole('figure')).toContainText('insurance-partners.pdf');
    await expect(home.footer).toContainText(t.footer);
    await expect(home.footer.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
      'href',
      'https://github.com/mahmoudmoo/docubot',
    );
  });

  test('has no serious or critical accessibility violations @smoke', async ({ page }, testInfo) => {
    const home = new HomePage(page);
    await home.goto(localeOf(testInfo));
    await expect(home.heading).toBeVisible();

    await expectNoA11yViolations(page);
  });

  test('does not scroll sideways on any viewport @smoke', async ({ page }, testInfo) => {
    await new HomePage(page).goto(localeOf(testInfo));
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('the hero CTA leads to signup', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const home = new HomePage(page);
    await home.goto(locale);
    await home.main.getByRole('link', { name: textFor(locale).signup }).click();

    await expect(page).toHaveURL(`/${locale}/signup`);
  });

  test('the header offers log in and start free', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    const home = new HomePage(page);
    await home.goto(locale);
    await expect(home.header.getByRole('link', { name: t.login })).toHaveAttribute(
      'href',
      `/${locale}/login`,
    );
    await home.header.getByRole('link', { name: t.startFree }).click();

    await expect(page).toHaveURL(`/${locale}/signup`);
  });

  test('both demo links open the live demo', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const t = textFor(locale);
    const home = new HomePage(page);
    await home.goto(locale);
    await expect(home.header.getByRole('link', { name: t.headerDemo })).toHaveAttribute(
      'href',
      `/${locale}/demo`,
    );
    await home.main.getByRole('link', { name: t.demo }).click();

    await expect(page).toHaveURL(`/${locale}/demo`);
  });

  test('the language switcher opens the other language and keeps it', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const other = locale === 'ar' ? 'en' : 'ar';
    const home = new HomePage(page);
    await home.goto(locale);
    await home.header.getByRole('link', { name: textFor(locale).switchTo }).click();

    await expect(page).toHaveURL(`/${other}`);
    await expect(page.locator('html')).toHaveAttribute('lang', other);
    await expect(home.heading).toHaveText(textFor(other).h1);
  });

  test('declares canonical, hreflang alternates and social metadata', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await new HomePage(page).goto(locale);

    const hreflangs = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((links) =>
        links.map((link) => [
          link.getAttribute('hreflang'),
          new URL(link.getAttribute('href') ?? '').pathname,
        ]),
      );
    expect(hreflangs).toEqual(
      expect.arrayContaining([
        ['ar', '/ar'],
        ['en', '/en'],
        ['x-default', '/ar'],
      ]),
    );
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(canonical ?? '').pathname).toBe(`/${locale}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{60,}/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      textFor(locale).title,
    );
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    const image = await page.request.get(new URL(ogImage ?? '').pathname);
    expect(image.headers()['content-type']).toBe('image/png');
  });
});

test.describe('crawler files', () => {
  test('serves a sitemap with language alternates and a robots.txt pointing at it', async ({
    request,
  }) => {
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    const xml = await sitemap.text();
    expect(xml).toContain('/en</loc>');
    expect(xml).toContain('/ar</loc>');
    expect(xml).toContain('hreflang="ar"');

    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
    expect(robots).toContain('Disallow: /api/');
  });
});
