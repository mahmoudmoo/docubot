import { useTranslations } from 'next-intl';

import { LanguageSwitcher } from '@/components/language-switcher';

export default function HomePage() {
  const t = useTranslations('landing');

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="absolute end-4 top-4">
        <LanguageSwitcher />
      </div>
      <h1 className="text-primary text-4xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="text-muted-foreground max-w-md text-base">{t('tagline')}</p>
    </main>
  );
}
