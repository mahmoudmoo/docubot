import { getTranslations } from 'next-intl/server';

import { AppShell } from '@/components/shell/app-shell';
import { SessionRecovery } from '@/components/shell/session-recovery';
import { ErrorState } from '@/components/ui/error-state';
import { fetchServerSession } from '@/lib/api/server';

import type { ReactNode } from 'react';

// Per-user and cookie-dependent: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * Layout of every authenticated screen. Security: the session is confirmed with the API on the
 * server *before* anything is rendered, so a forged or expired cookie never shows protected UI
 * (`src/proxy.ts` only checks that a cookie exists).
 */
export default async function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  const result = await fetchServerSession();

  if (result.status === 'error') {
    const t = await getTranslations('shell');
    return (
      <main className="mx-auto max-w-md p-6">
        <ErrorState title={t('loadError')} />
      </main>
    );
  }
  if (result.status === 'unauthorized') {
    // The access cookie is missing or expired: only the browser can renew it (the refresh
    // cookie is scoped to the auth routes), and it logs out if it cannot.
    return <SessionRecovery />;
  }
  return <AppShell session={result.session}>{children}</AppShell>;
}
