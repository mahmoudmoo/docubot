import { defineRouting } from 'next-intl/routing';

/**
 * Every locale the app serves. Arabic is the default (the primary market), English the
 * alternative. Security: any other `[locale]` URL segment is rejected with a 404, so the
 * value is safe to use for file lookups (`messages/<locale>.json`) and the `<html lang>` attribute.
 */
export const routing = defineRouting({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
  // First visit: Accept-Language decides; afterwards the NEXT_LOCALE cookie remembers the choice.
  localeDetection: true,
  localeCookie: { name: 'NEXT_LOCALE', sameSite: 'lax' },
});

export type Locale = (typeof routing.locales)[number];

export const RTL_LOCALES: readonly Locale[] = ['ar'];

/** Text direction of a locale, applied as `<html dir>`. */
export function getDirection(locale: Locale): 'rtl' | 'ltr' {
  return RTL_LOCALES.includes(locale) ? 'rtl' : 'ltr';
}
