import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import ar from '../../messages/ar.json';
import en from '../../messages/en.json';

import type { ReactElement } from 'react';

/** Renders under next-intl with the real message files (English unless told otherwise). */
export function renderWithIntl(ui: ReactElement, locale: 'en' | 'ar' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en}>
      {ui}
    </NextIntlClientProvider>,
  );
}
