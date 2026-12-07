import { MessageSquareText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

/** Each language is always written in its own script, whatever the current locale. */
const NATIVE_NAMES = new Map<Locale, string>([
  ['ar', 'العربية'],
  ['en', 'English'],
]);

const BRAND = 'DocuBot';

const outline = buttonVariants({ variant: 'secondary' });

/**
 * Landing header: logo, language switcher, live demo, log in, start free.
 *
 * The language switcher is a plain locale link rather than the dashboard's button: it needs no
 * client JavaScript, so the page stays statically generated and crawlers can follow it.
 * The demo link is a full page load (`<a>`) because the demo embeds the widget, which must not
 * outlive that page.
 */
export function LandingHeader() {
  const t = useTranslations('landing.header');
  const locale = useLocale() as Locale;
  const target = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;

  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-5 sm:px-6">
      <Link
        href="/"
        aria-label={t('homeLabel')}
        className="focus-visible:ring-ring flex items-center gap-2 rounded-md text-base font-semibold focus-visible:ring-2 focus-visible:outline-none"
      >
        <MessageSquareText className="text-primary size-6 rtl:-scale-x-100" aria-hidden="true" />
        {BRAND}
      </Link>
      <nav aria-label={t('navLabel')}>
        <ul className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/" locale={target} lang={target} hrefLang={target} className={outline}>
              {NATIVE_NAMES.get(target)}
            </Link>
          </li>
          <li>
            <a href={`/${locale}/demo`} className={outline}>
              {t('liveDemo')}
            </a>
          </li>
          <li>
            <Link href="/login" className={outline}>
              {t('login')}
            </Link>
          </li>
          <li>
            <Link href="/signup" className={cn(buttonVariants({ variant: 'primary' }))}>
              {t('startFree')}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
