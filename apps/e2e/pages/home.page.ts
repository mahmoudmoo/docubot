import type { Locator, Page } from '@playwright/test';

/** Page Object for the public home page (`/`). */
export class HomePage {
  readonly heading: Locator;
  readonly tagline: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.tagline = page.getByRole('main').getByRole('paragraph');
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
  }
}
