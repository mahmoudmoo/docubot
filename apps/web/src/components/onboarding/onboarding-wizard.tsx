'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useRouter } from '@/i18n/navigation';
import { fetchMe, logout } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import { fetchWorkspace, updateOnboarding } from '@/lib/api/workspace';
import { cn } from '@/lib/utils';
import type { Workspace } from '@docubot/shared';

import { StepPills } from './step-pills';
import { STEPS } from './steps';

type State =
  | { status: 'loading' }
  | { status: 'ready'; step: number; workspace: Workspace }
  | { status: 'error' };

/**
 * The 4-step onboarding wizard. The current step lives on the server (`/auth/me`), so a reload,
 * a logout or another device resumes exactly where the owner left off. The shell owns the frame
 * (pills, card, Back/Continue); each step in the registry only renders its form.
 */
export function OnboardingWizard() {
  const t = useTranslations('onboarding');
  const api = useApiClient();
  const router = useRouter();
  const formId = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canContinue, setCanContinue] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([fetchMe(api), fetchWorkspace(api)])
      .then(([me, workspace]) => {
        if (active) {
          setState({ status: 'ready', step: me.workspace.onboardingStep, workspace });
        }
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [api, loadAttempt]);

  const onLogout = async () => {
    try {
      await logout(api);
    } finally {
      // Cookies are cleared server-side; leave even if the call failed so the user is not stuck.
      router.replace('/login');
    }
  };

  /** Runs one wizard transition with shared busy/error handling. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="flex items-center justify-end gap-1">
      <LanguageSwitcher />
      <Button variant="ghost" onClick={() => void onLogout()}>
        {t('logout')}
      </Button>
    </div>
  );

  if (state.status !== 'ready') {
    return (
      <main className="bg-muted/60 flex min-h-dvh flex-col items-center px-4 py-4">
        <div className="w-full max-w-2xl">
          {header}
          {state.status === 'loading' ? (
            <div className="mt-6 flex flex-col gap-4" role="status" aria-label={t('loading')}>
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <div className="mt-6">
              <ErrorState
                title={t('loadError')}
                retryLabel={t('retry')}
                onRetry={() => {
                  setState({ status: 'loading' });
                  setLoadAttempt((attempt) => attempt + 1);
                }}
              />
            </div>
          )}
        </div>
      </main>
    );
  }

  const { step, workspace } = state;
  const definition = STEPS[step - 1] ?? STEPS[0];
  if (!definition) {
    return null;
  }
  const { Component, id } = definition;
  const isLast = step === STEPS.length;

  const onContinue = (save?: () => Promise<Workspace>) =>
    run(async () => {
      const saved = save ? await save() : workspace;
      if (isLast) {
        await updateOnboarding(api, { completed: true });
        // Stay busy while navigating so the button cannot be pressed twice.
        router.replace('/dashboard');
        return;
      }
      const next = await updateOnboarding(api, { step: step + 1 });
      // Each step starts with Continue enabled; a step that needs more disables it on mount.
      setCanContinue(true);
      setState({ status: 'ready', step: next.onboardingStep, workspace: { ...saved, ...next } });
    });

  const onBack = () =>
    run(async () => {
      const previous = await updateOnboarding(api, { step: step - 1 });
      setCanContinue(true);
      setState({ status: 'ready', step: previous.onboardingStep, workspace: previous });
    });

  return (
    <main className="bg-muted/60 flex min-h-dvh flex-col items-center px-4 py-4">
      <div className={cn('w-full', id === 'bot' ? 'max-w-4xl' : 'max-w-2xl')}>
        {header}
        <div className="mt-6 flex flex-col gap-4">
          <StepPills
            label={t('progress')}
            current={step}
            labels={STEPS.map((definitionOfStep) => t(`steps.${definitionOfStep.id}.pill`))}
          />
          <Card className="p-6">
            <h1 className="text-foreground text-xl font-semibold tracking-tight">
              {t(`steps.${id}.title`)}
            </h1>
            <div className="mt-5 flex flex-col gap-4">
              {failed ? <FormAlert>{t('errors.generic')}</FormAlert> : null}
              <Component
                key={id}
                workspace={workspace}
                formId={formId}
                onContinue={onContinue}
                setCanContinue={setCanContinue}
              />
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                disabled={step === 1 || busy}
                onClick={() => void onBack()}
              >
                {t('back')}
              </Button>
              <Button type="submit" form={formId} loading={busy} disabled={!canContinue}>
                {isLast ? t('finish') : t('continue')}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </main>
  );
}
