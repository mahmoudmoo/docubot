import { expect, test } from '../fixtures';

// Temporary: fails on purpose to prove CI uploads the trace + report. Reverted in the next commit.
test('demo failure uploads trace and report', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not DocuBot', {
    timeout: 2000,
  });
});
