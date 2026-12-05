'use client';

import { useTranslations } from 'next-intl';

import type { StepProps } from './steps';

/** Placeholder body for steps whose screens arrive in later issues. */
export function ComingSoonStep({ workspace, formId, onContinue }: StepProps) {
  const t = useTranslations('onboarding');
  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        void onContinue(() => Promise.resolve(workspace));
      }}
    >
      <p className="text-muted-foreground text-sm">{t('comingSoon')}</p>
    </form>
  );
}
