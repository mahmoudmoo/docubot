'use client';

import { useRouter as useNextRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { useRouter } from '@/i18n/navigation';
import { fetchMe, logout } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';

const ATTEMPT_KEY = 'docubot:session-recovery';

/**
 * Shown when the server could not confirm the session (typically the 15-minute access cookie
 * expired). The refresh cookie is only sent to the auth routes, so only the browser can renew
 * it: call `/auth/me` through the auto-refreshing client, then re-render on the server. If that
 * fails (or already failed once in this tab, which would otherwise loop) log out, which clears
 * the session hint cookie so `src/proxy.ts` stops bouncing back to a protected page.
 * Nothing private is rendered meanwhile.
 */
export function SessionRecovery() {
  const t = useTranslations('shell');
  const api = useApiClient();
  const router = useRouter();
  const nextRouter = useNextRouter();

  useEffect(() => {
    let active = true;
    const giveUp = async () => {
      sessionStorage.removeItem(ATTEMPT_KEY);
      await logout(api).catch(() => undefined);
      if (active) router.replace('/login');
    };

    if (sessionStorage.getItem(ATTEMPT_KEY) !== null) {
      void giveUp();
    } else {
      sessionStorage.setItem(ATTEMPT_KEY, '1');
      fetchMe(api)
        .then(() => {
          if (active) nextRouter.refresh();
        })
        .catch(() => giveUp());
    }
    return () => {
      active = false;
    };
  }, [api, router, nextRouter]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3" aria-busy="true">
      <p className="text-muted-foreground text-sm">{t('restoringSession')}</p>
      <Skeleton className="h-2 w-40" />
    </main>
  );
}
