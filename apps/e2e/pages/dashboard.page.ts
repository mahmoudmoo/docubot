import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `dashboard`). */
const COPY = {
  en: {
    title: 'Dashboard',
    conversations: 'Conversations',
    topQuestions: 'Top questions',
    attention: 'Needs your attention',
    review: 'Review unanswered',
    range30: '30 days',
    leftEmail: 'left an email',
  },
  ar: {
    title: 'لوحة التحكم',
    conversations: 'المحادثات',
    topQuestions: 'أكثر الأسئلة تكرارًا',
    attention: 'يحتاج إلى انتباهك',
    review: 'مراجعة الأسئلة بدون إجابة',
    range30: '٣٠ يومًا',
    leftEmail: 'ترك بريده الإلكتروني',
  },
} as const;

/** Page Object for /[locale]/dashboard. */
export class DashboardPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly topQuestions: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1 });
    this.topQuestions = page.getByRole('list', { name: this.copy.topQuestions });
  }

  async goto(): Promise<void> {
    await this.page.goto(`/${this.locale}/dashboard`);
  }

  /** The big number of the stat card with this label. */
  cardValue(label: string): Locator {
    return this.page.getByText(label, { exact: true }).locator('xpath=following-sibling::p[1]');
  }
}
