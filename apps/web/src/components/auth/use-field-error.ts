'use client';

import { useTranslations } from 'next-intl';

import type { FieldError } from 'react-hook-form';

/**
 * Translates a validation error. The shared Zod schemas use i18n keys as messages
 * (`passwordTooShort`), so the same schema validates on the API and speaks both languages here.
 * Each feature keeps its keys in its own `<namespace>.validation` block.
 */
export function useFieldError(
  namespace:
    'auth.validation' | 'onboarding.validation' | 'settings.validation' = 'auth.validation',
): (error: FieldError | undefined) => string | undefined {
  const t = useTranslations(namespace);
  return (error) => {
    if (!error?.message) {
      return undefined;
    }
    return t.has(error.message) ? t(error.message) : t('invalid');
  };
}
