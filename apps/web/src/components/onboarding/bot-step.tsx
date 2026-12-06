'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { BotSettingsForm } from '@/components/bot/bot-settings-form';
import {
  type BotErrors,
  useBotDraft,
  validateBot,
  withoutErrors,
} from '@/components/bot/bot-values';
import { useBot, useUpdateBot } from '@/components/bot/use-bot';
import { WidgetPreview } from '@/components/bot/widget-preview';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { Bot } from '@docubot/shared';

import type { StepProps } from './steps';

const FIELDS = ['name', 'welcomeMessage', 'color', 'suggestedQuestions'] as const;

function BotStepForm({ bot, formId, onContinue, workspace }: StepProps & { bot: Bot }) {
  const update = useUpdateBot();
  const { values, setValues } = useBotDraft(bot);
  const [errors, setErrors] = useState<BotErrors>({});

  const onSubmit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const result = validateBot(values, FIELDS);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    // Saves on Continue; the wizard only advances if this resolves.
    void onContinue(async () => {
      await update.mutateAsync(result.payload);
      return workspace;
    });
  };

  return (
    <form
      id={formId}
      noValidate
      onSubmit={onSubmit}
      className="grid items-start gap-6 md:grid-cols-2"
    >
      <BotSettingsForm
        variant="onboarding"
        values={values}
        errors={errors}
        onChange={(patch) => {
          setValues((current) => ({ ...current, ...patch }));
          setErrors((current) => withoutErrors(current, patch));
        }}
      />
      <WidgetPreview
        name={values.name}
        welcomeMessage={values.welcomeMessage}
        color={values.color}
        suggestedQuestions={values.suggestedQuestions}
      />
    </form>
  );
}

/** Step 3: name, greeting, colour and suggested questions with a live preview; saves on Continue. */
export function BotStep(props: StepProps) {
  const t = useTranslations('widget');
  const bot = useBot();
  const { setCanContinue } = props;
  const ready = bot.isSuccess;

  useEffect(() => {
    // Nothing to save until the bot has loaded.
    setCanContinue(ready);
  }, [ready, setCanContinue]);

  if (bot.isPending) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  if (bot.isError) {
    return (
      <ErrorState
        title={t('loadError')}
        retryLabel={t('retry')}
        onRetry={() => void bot.refetch()}
      />
    );
  }
  return <BotStepForm {...props} bot={bot.data} />;
}
