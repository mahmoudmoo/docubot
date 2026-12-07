import type { Locator, Page } from '@playwright/test';

/** Page Object for the public landing page (`/[locale]`). */
export class HomePage {
  readonly heading: Locator;
  readonly header: Locator;
  readonly main: Locator;
  readonly footer: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.header = page.getByRole('banner');
    this.main = page.getByRole('main');
    this.footer = page.getByRole('contentinfo');
  }

  async goto(locale: 'en' | 'ar'): Promise<void> {
    await this.page.goto(`/${locale}`);
  }
}
