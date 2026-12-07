'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { useBot } from '@/components/bot/use-bot';
import { EmbedSnippet } from '@/components/install/embed-snippet';
import { PasteGuide } from '@/components/install/paste-guide';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';

import type { StepProps } from './steps';

/** Onboarding step 4: copy the snippet, optionally test it, then finish. */
export function InstallStep({ workspace, formId, onContinue, setCanContinue }: StepProps) {
  const t = useTranslations('install');
  const bot = useBot();

  // Finishing without a snippet to copy would be pointless; wait until the bot has loaded.
  const ready = bot.isSuccess;
  useEffect(() => {
    setCanContinue(ready);
  }, [ready, setCanContinue]);

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        void onContinue(() => Promise.resolve(workspace));
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-muted-foreground text-sm">{t('stepIntro')}</p>
      {bot.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-20 w-full" />
        </div>
      ) : bot.isError ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void bot.refetch()}
        />
      ) : (
        <>
          <EmbedSnippet publicKey={bot.data.publicKey} />
          <p className="text-muted-foreground text-sm">{t('domainsNote')}</p>
          <Link href="/playground" className="text-primary w-fit text-sm font-semibold underline">
            {t('testInPlayground')}
          </Link>
          <PasteGuide />
        </>
      )}
    </form>
  );
}
