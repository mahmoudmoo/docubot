import { hasLocale, type AbstractIntlMessages } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';

import { routing } from './routing';

// `requestLocale` is deprecated in favour of `next/root-params`, but root params only cover
// segments above the first layout, and our root `app/layout.tsx` sits above `[locale]`. Moving
// to it means restructuring the layouts, so it stays a follow-up (DOC-26 PR notes).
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
