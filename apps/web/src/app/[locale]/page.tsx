import { useLocale, useTranslations } from 'next-intl';

import { LanguageSwitcher } from '@/components/language-switcher';

export default function HomePage() {
  const t = useTranslations('landing');
  const locale = useLocale();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="absolute end-4 top-4">
        <LanguageSwitcher />
      </div>
      <h1 className="text-primary text-4xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="text-muted-foreground max-w-md text-base">{t('tagline')}</p>
      {/* A full page load: the demo embeds the widget, which must not outlive that page. */}
      <a
        href={`/${locale}/demo`}
        className="bg-primary text-primary-foreground focus-visible:ring-ring mt-3 rounded-md px-5 py-2.5 text-sm font-medium hover:opacity-90 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {t('liveDemo')}
      </a>
    </main>
  );
}
