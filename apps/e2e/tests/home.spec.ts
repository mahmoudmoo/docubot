import { expect, test } from '../fixtures';
import { HomePage } from '../pages/home.page';
import { expectNoA11yViolations } from '../support/a11y';

test.describe('home page', { tag: '@smoke' }, () => {
  test('renders the DocuBot title and heading', async ({ page }) => {
    const home = new HomePage(page);
    await home.goto();

    await expect(page).toHaveTitle('DocuBot');
    await expect(home.heading).toHaveText('DocuBot');
    await expect(home.tagline).toBeVisible();
  });

  test('has no serious or critical accessibility violations', async ({ page }) => {
    const home = new HomePage(page);
    await home.goto();
    await expect(home.heading).toBeVisible();

    await expectNoA11yViolations(page);
  });
});
