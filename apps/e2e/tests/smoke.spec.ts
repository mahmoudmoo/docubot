import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('smoke', () => {
  test('home page loads with the DocuBot title and heading', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('DocuBot');
    await expect(page.getByRole('heading', { level: 1, name: 'DocuBot' })).toBeVisible();
  });

  test('home page has no serious or critical accessibility violations', async ({ page }) => {
    await page.goto('/');

    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );

    expect(blocking).toEqual([]);
  });
});
