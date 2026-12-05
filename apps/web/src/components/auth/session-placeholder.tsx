'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useRouter } from '@/i18n/navigation';
import { fetchMe, logout } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import type { AuthSession } from '@docubot/shared';

type State =
  { status: 'loading' } | { status: 'ready'; session: AuthSession } | { status: 'error' };

/**
 * Minimal authenticated landing used by /onboarding and /dashboard until their real screens
 * arrive (DOC-8, DOC-9). It proves the session end to end: it loads `/auth/me` through the
 * auto-refreshing client and offers log out.
 */
export function SessionPlaceholder({ title }: { title: string }) {
  const t = useTranslations('auth');
  const api = useApiClient();
  const router = useRouter();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetchMe(api)
      .then((session) => {
        if (active) setState({ status: 'ready', session });
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [api]);

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout(api);
    } finally {
      // Cookies are cleared server-side; leave even if the call failed so the user is not stuck.
      router.replace('/login');
    }
  };

  return (
    <main className="bg-muted/60 flex min-h-dvh flex-col items-center px-4 py-12 sm:py-16">
      <div className="absolute end-4 top-4">
        <LanguageSwitcher />
      </div>
      <Card className="flex w-full max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {state.status === 'loading' ? <Skeleton className="h-5 w-48" /> : null}
        {state.status === 'error' ? <ErrorState title={t('sessionErrorTitle')} /> : null}
        {state.status === 'ready' ? (
          <p className="text-muted-foreground text-sm">
            {t('signedInAs', { name: state.session.user.name })}
          </p>
        ) : null}
        <Button
          variant="ghost"
          loading={loggingOut}
          onClick={() => void onLogout()}
          className="self-start"
        >
          {t('logout')}
        </Button>
      </Card>
    </main>
  );
}
