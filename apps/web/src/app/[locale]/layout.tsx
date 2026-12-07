import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ToastProvider } from '@/components/ui/toast';
import { getDirection, routing } from '@/i18n/routing';
import { QueryProvider } from '@/lib/query/query-provider';

import { inter, plexArabic } from '../fonts';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

interface LocaleLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: Pick<LocaleLayoutProps, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'landing' });
  return { title: 'DocuBot', description: t('tagline') };
}

export default async function LocaleLayout({ children, params }: Readonly<LocaleLayoutProps>) {
  const { locale } = await params;
  // Security: only allow-listed locales reach `<html lang>` or the message loader.
  if (!hasLocale(routing.locales, locale)) notFound();
  // Lets pages that are statically generated (the landing page) render without request-time locale detection.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the same call in page.tsx
  setRequestLocale(locale);

  return (
    <html
      lang={locale}
      dir={getDirection(locale)}
      className={`${inter.variable} ${plexArabic.variable}`}
    >
      <body>
        <NextIntlClientProvider>
          <QueryProvider>
            <ToastProvider>{children}</ToastProvider>
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
