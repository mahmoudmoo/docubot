'use client';

import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';

import { AccountCard } from './account-card';
import { DeleteWorkspaceCard } from './delete-workspace-card';
import { useSettings } from './use-settings';
import { WorkspaceCard } from './workspace-card';

/** The Settings page: workspace details, account, and the danger zone. */
export function SettingsView() {
  const t = useTranslations('settings');
  const settings = useSettings();

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      {settings.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : settings.isError ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void settings.refetch()}
        />
      ) : (
        <>
          <WorkspaceCard workspace={settings.data.workspace} />
          <AccountCard email={settings.data.user.email} />
          <DeleteWorkspaceCard phrase={settings.data.workspace.name ?? settings.data.user.email} />
        </>
      )}
    </div>
  );
}
