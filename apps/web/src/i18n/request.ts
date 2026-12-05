import { hasLocale, type AbstractIntlMessages } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';

import { routing } from './routing';

// next-intl's stable API; the `next/root-params` replacement is still experimental in Next 15.
// eslint-disable-next-line @typescript-eslint/no-deprecated -- see above
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  // Falls back to the default for anything outside the allow-list (never imports an arbitrary file).
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: ((await import(`../../messages/${locale}.json`)) as { default: AbstractIntlMessages })
      .default,
  };
});
