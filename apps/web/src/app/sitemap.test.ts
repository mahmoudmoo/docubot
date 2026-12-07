import { describe, expect, it } from 'vitest';

import robots from './robots';
import sitemap from './sitemap';

describe('sitemap', () => {
  it('lists each public page in both languages with hreflang alternates', () => {
    const entries = sitemap();
    expect(entries).toHaveLength(6);
    const landing = entries.find((entry) => entry.url.endsWith('/en'));
    expect(landing?.alternates?.languages).toMatchObject({
      ar: expect.stringMatching(/\/ar$/) as string,
      en: expect.stringMatching(/\/en$/) as string,
    });
    expect(entries.map((entry) => entry.url)).toContain('https://docubot-web.vercel.app/ar/demo');
  });
});

describe('robots', () => {
  it('allows crawling, hides the signed-in app and points to the sitemap', () => {
    const result = robots();
    expect(result.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(result.rules).toMatchObject({ allow: '/' });
    expect(JSON.stringify(result.rules)).toContain('/*/dashboard');
  });
});
