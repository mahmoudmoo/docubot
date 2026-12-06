import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `playground`). */
const COPY = {
  en: {
    title: 'Playground',
    input: 'Your question',
    helpful: 'Helpful answer',
    retrieval: 'Retrieval details',
    clear: 'Clear chat',
  },
  ar: {
    title: 'ساحة التجربة',
    input: 'سؤالك',
    helpful: 'إجابة مفيدة',
    retrieval: 'تفاصيل البحث',
    clear: 'مسح المحادثة',
  },
} as const;

/** Page Object for /[locale]/playground. */
export class PlaygroundPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly input: Locator;
  readonly chat: Locator;
  /** Bubbles of the conversation, oldest first. */
  readonly messages: Locator;
  readonly retrieval: Locator;
  readonly chunks: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1, name: this.copy.title });
    this.input = page.getByRole('textbox', { name: this.copy.input });
    this.chat = page.getByTestId('chat-scroll');
    this.messages = page.getByRole('log').locator('li');
    this.retrieval = page.getByRole('region', { name: this.copy.retrieval });
    this.chunks = page.getByTestId('retrieval-chunk');
  }

  async goto(): Promise<void> {
    await this.page.goto(`/${this.locale}/playground`);
    await this.heading.waitFor();
  }

  /** Types a question, sends it with Enter, and waits until the answer has finished streaming. */
  async ask(question: string): Promise<Locator> {
    await this.input.fill(question);
    await this.input.press('Enter');
    const answer = this.messages.last();
    await answer.locator('[aria-busy="false"]').waitFor();
    return answer;
  }

  /** The similarity scores shown in the retrieval panel. */
  async scores(): Promise<{ score: number; above: boolean; amber: boolean }[]> {
    return this.chunks.locator('[data-score]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        score: Number(node.getAttribute('data-score')),
        above: node.getAttribute('data-above') === 'true',
        amber: node.classList.contains('text-warning'),
      })),
    );
  }
}
