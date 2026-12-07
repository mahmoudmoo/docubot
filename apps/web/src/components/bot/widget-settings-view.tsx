'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { InstallSection } from '@/components/install/install-section';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import type { Bot } from '@docubot/shared';

import { BotSettingsForm } from './bot-settings-form';
import { type BotErrors, useBotDraft, validateBot, withoutErrors } from './bot-values';
import { useBot, useUpdateBot } from './use-bot';
import { useUnsavedChangesGuard } from './use-unsaved-changes-guard';
import { WidgetPreview } from './widget-preview';

const FIELDS = [
  'name',
  'welcomeMessage',
  'color',
  'suggestedQuestions',
  'allowedDomains',
  'similarityThreshold',
] as const;

/** The editor, mounted only once the bot is loaded so its draft starts from real data. */
function WidgetSettingsEditor({ bot }: { bot: Bot }) {
  const t = useTranslations('widget');
  const toast = useToast();
  const update = useUpdateBot();
  const { values, setValues, dirty, markSaved } = useBotDraft(bot);
  const [errors, setErrors] = useState<BotErrors>({});
  const guardDialog = useUnsavedChangesGuard(dirty);

  const onSubmit = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    const result = validateBot(values, FIELDS);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    try {
      markSaved(await update.mutateAsync(result.payload));
      toast.show(t('saved'));
    } catch {
      toast.show(t('saveFailed'), 'error');
    }
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <form
          noValidate
          onSubmit={(event) => void onSubmit(event)}
          className="border-border bg-background flex flex-col gap-5 rounded-lg border p-5"
        >
          <BotSettingsForm
            variant="widget"
            values={values}
            errors={errors}
            onChange={(patch) => {
              setValues((current) => ({ ...current, ...patch }));
              setErrors((current) => withoutErrors(current, patch));
            }}
          />
          <div>
            <Button type="submit" loading={update.isPending} disabled={!dirty}>
              {t('save')}
            </Button>
          </div>
        </form>
        <InstallSection bot={bot} />
      </div>
      <aside className="flex flex-col gap-2 lg:sticky lg:top-6">
        <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          {t('previewTitle')}
        </h2>
        <WidgetPreview
          name={values.name}
          welcomeMessage={values.welcomeMessage}
          color={values.color}
          suggestedQuestions={values.suggestedQuestions}
        />
      </aside>
      {guardDialog}
    </div>
  );
}

/** The "Widget & install" page: bot settings on the left, live preview on the right. */
export function WidgetSettingsView() {
  const t = useTranslations('widget');
  const bot = useBot();

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
      </header>
      {bot.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-10 w-1/2" />
        </div>
      ) : bot.isError ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void bot.refetch()}
        />
      ) : (
        <WidgetSettingsEditor bot={bot.data} />
      )}
    </div>
  );
}
