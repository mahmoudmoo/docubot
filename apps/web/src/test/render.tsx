import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import { ToastProvider } from '@/components/ui/toast';

import ar from '../../messages/ar.json';
import en from '../../messages/en.json';

import type { ReactElement } from 'react';

/**
 * Renders under next-intl with the real message files (English unless told otherwise) and a
 * fresh TanStack Query cache without retries, so every test starts from an empty cache.
 */
export function renderWithIntl(
  ui: ReactElement,
  locale: 'en' | 'ar' = 'en',
  options: { toasts?: boolean } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en}>
          {options.toasts === true ? <ToastProvider>{ui}</ToastProvider> : ui}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  };
}
