import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { LandingFooter } from '@/components/landing/landing-footer';
import { LandingHeader } from '@/components/landing/landing-header';
import { UseCases } from '@/components/landing/use-cases';
import { routing } from '@/i18n/routing';
import { localeAlternates, openGraphLocale } from '@/lib/seo';

import type { Metadata } from 'next';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Pre-renders the landing page for every locale at build time. Only this page opts in: the signed-in
 * pages read search params and stay dynamic.
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'landing.meta' });
  const alternates = localeAlternates(locale, '');
  return {
    title: { absolute: t('title') },
    description: t('description'),
    alternates,
    openGraph: {
      type: 'website',
      siteName: 'DocuBot',
      title: t('title'),
      description: t('description'),
      url: alternates.canonical,
      locale: openGraphLocale(locale),
      alternateLocale: routing.locales
        .filter((other) => other !== locale)
        .map((other) => openGraphLocale(other)),
    },
    twitter: { card: 'summary_large_image', title: t('title'), description: t('description') },
  };
}

/**
 * Public landing page (`/[locale]`). Statically generated for every locale at build time
 * (`generateStaticParams` above), so it is served from the CDN with no server work.
 */
export default async function HomePage({ params }: Readonly<HomePageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering; `next/root-params` is still experimental in Next 15 (see i18n/request.ts)
  setRequestLocale(locale);

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <LandingHeader />
      <main className="flex-1">
        <Hero />
        <HowItWorks />
        <UseCases />
      </main>
      <LandingFooter />
    </div>
  );
}
