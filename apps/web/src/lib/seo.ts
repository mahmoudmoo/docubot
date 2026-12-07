import { routing, type Locale } from '@/i18n/routing';

import { getSiteUrl } from './site-url';

/** `og:locale` values (language_TERRITORY) for each served locale. */
const OPEN_GRAPH_LOCALES = new Map<Locale, string>([
  ['ar', 'ar_EG'],
  ['en', 'en_US'],
]);

export function openGraphLocale(locale: Locale): string {
  return OPEN_GRAPH_LOCALES.get(locale) ?? 'en_US';
}

/** Absolute URL of a localized path, e.g. `localizedUrl('en', '/demo')`. `''` is the landing page. */
export function localizedUrl(locale: Locale, path: string): string {
  return `${getSiteUrl()}/${locale}${path}`;
}

/**
 * Canonical URL plus `hreflang` alternates (one per locale and `x-default`, the default locale)
 * for a localized path, so search engines serve each visitor the right language version.
 */
export function localeAlternates(
  locale: Locale,
  path: string,
): { canonical: string; languages: Record<string, string> } {
  return {
    canonical: localizedUrl(locale, path),
    languages: {
      ...Object.fromEntries(routing.locales.map((other) => [other, localizedUrl(other, path)])),
      'x-default': localizedUrl(routing.defaultLocale, path),
    },
  };
}
