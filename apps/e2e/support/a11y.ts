import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);

/**
 * Runs axe-core (WCAG 2.1 A/AA rules) on the current page and fails on any `serious` or
 * `critical` violation (Engineering Standards §11). Every finding, minor ones included, is
 * attached to the test report so it stays visible without failing the run.
 *
 * @param options.exclude CSS selectors to skip, e.g. a third-party embed outside our control.
 */
export async function expectNoA11yViolations(
  page: Page,
  options: { exclude?: readonly string[] } = {},
): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector);

  const { violations } = await builder.analyze();
  if (violations.length > 0) {
    await test.info().attach('axe-violations.json', {
      body: JSON.stringify(violations, null, 2),
      contentType: 'application/json',
    });
  }

  const blocking = violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ''))
    .map(({ id, impact, help, nodes }) => ({
      id,
      impact,
      help,
      targets: nodes.map((node) => node.target.join(' ')),
    }));
  expect(blocking, `serious/critical accessibility violations on ${page.url()}`).toEqual([]);
}
