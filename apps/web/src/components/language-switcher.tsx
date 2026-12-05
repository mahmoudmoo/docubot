'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useTransition } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

import { Button } from './ui/button';

/** Each language is always written in its own script, whatever the current locale. */
const NATIVE_NAMES = new Map<Locale, string>([
  ['ar', 'العربية'],
  ['en', 'English'],
]);

/**
 * Switches to the other locale and stays on the same page (path and query string).
 * The target's own name is shown, as in the prototype's top bar.
 */
export function LanguageSwitcher() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const target = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;
  const query = searchParams.toString();

  return (
    <Button
      variant="ghost"
      lang={target}
      disabled={pending}
      onClick={() => {
        startTransition(() => {
          router.replace(query ? `${pathname}?${query}` : pathname, { locale: target });
        });
      }}
    >
      {NATIVE_NAMES.get(target)}
    </Button>
  );
}
