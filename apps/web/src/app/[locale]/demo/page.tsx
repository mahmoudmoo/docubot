import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { DemoSite } from '@/components/demo/demo-site';
import { routing } from '@/i18n/routing';
import { localeAlternates } from '@/lib/seo';
import { resolveDemoBotKey } from '@docubot/shared';

import type { Metadata } from 'next';

interface DemoPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: DemoPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'demo' });
  return {
    title: t('meta.title'),
    description: t('meta.description'),
    alternates: localeAlternates(locale, '/demo'),
  };
}

/**
 * Public demo page (`/[locale]/demo`, no login). The bot key is inlined at build time from
 * `NEXT_PUBLIC_DEMO_BOT_KEY` (a Vercel "Config" variable, not a secret); unset or malformed, it
 * falls back to the fixed `DEMO_BOT_PUBLIC_KEY` that `pnpm seed:demo` gives the demo bot.
 */
export default function DemoPage() {
  return <DemoSite botKey={resolveDemoBotKey(process.env.NEXT_PUBLIC_DEMO_BOT_KEY)} />;
}
