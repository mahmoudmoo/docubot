import { useTranslations } from 'next-intl';

/** Public repository of the portfolio project. */
export const GITHUB_URL = 'https://github.com/mahmoudmoo/docubot';

export function LandingFooter() {
  const t = useTranslations('landing.footer');

  return (
    <footer className="border-border mt-8 border-t">
      <div className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm sm:px-6">
        <p>{t('text')}</p>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('githubLabel')}
          className="text-foreground focus-visible:ring-ring rounded-md font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          {t('github')}
        </a>
      </div>
    </footer>
  );
}
