import { describe, expect, it } from 'vitest';

import { localeAlternates, localizedUrl, openGraphLocale } from './seo';
import { DEFAULT_SITE_URL } from './site-url';

describe('seo helpers', () => {
  it('builds absolute localized URLs', () => {
    expect(localizedUrl('en', '')).toBe(`${DEFAULT_SITE_URL}/en`);
    expect(localizedUrl('ar', '/demo')).toBe(`${DEFAULT_SITE_URL}/ar/demo`);
  });

  it('maps locales to og:locale values', () => {
    expect(openGraphLocale('ar')).toBe('ar_EG');
    expect(openGraphLocale('en')).toBe('en_US');
  });

  it('lists every locale plus x-default (the default locale) as alternates', () => {
    expect(localeAlternates('en', '')).toEqual({
      canonical: `${DEFAULT_SITE_URL}/en`,
      languages: {
        ar: `${DEFAULT_SITE_URL}/ar`,
        en: `${DEFAULT_SITE_URL}/en`,
        'x-default': `${DEFAULT_SITE_URL}/ar`,
      },
    });
  });
});
