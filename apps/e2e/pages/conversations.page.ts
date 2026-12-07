import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `conversations`). */
const COPY = {
  en: {
    title: 'Conversations',
    list: 'Conversations',
    unanswered: /^Unanswered/,
    negative: /^Negative feedback/,
    addAnswer: 'Add answer to knowledge base',
    dialog: 'Add answer to knowledge base',
    question: 'Question',
    answer: 'Answer',
    save: 'Save to knowledge base',
    leadNote: 'Visitor left their email:',
    ready: 'Ready',
  },
  ar: {
    title: 'المحادثات',
    list: 'المحادثات',
    unanswered: /^بدون إجابة/,
    negative: /^تقييم سلبي/,
    addAnswer: 'أضف إجابة إلى قاعدة المعرفة',
    dialog: 'أضف إجابة إلى قاعدة المعرفة',
    question: 'السؤال',
    answer: 'الإجابة',
    save: 'حفظ في قاعدة المعرفة',
    leadNote: 'ترك الزائر بريده الإلكتروني:',
    ready: 'جاهز',
  },
} as const;

/** Page Object for /[locale]/conversations. */
export class ConversationsPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly list: Locator;
  readonly leadNote: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1 });
    this.list = page.getByRole('list', { name: this.copy.list });
    this.leadNote = page.getByTestId('lead-note');
  }

  async goto(search = ''): Promise<void> {
    await this.page.goto(`/${this.locale}/conversations${search}`);
  }

  filter(name: 'unanswered' | 'negative'): Locator {
    return this.page.getByRole('button', {
      name: name === 'unanswered' ? this.copy.unanswered : this.copy.negative,
    });
  }

  /** A row of the master list, found by (part of) its question or number. */
  row(text: string | RegExp): Locator {
    return this.list.getByRole('listitem').filter({ hasText: text });
  }

  /** The open conversation's messages. */
  get messages(): Locator {
    return this.page.getByRole('list', { name: /Messages|الرسائل/ }).getByRole('listitem');
  }
}
