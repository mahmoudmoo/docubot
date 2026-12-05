'use client';

import { useTranslations } from 'next-intl';

import type { FieldError } from 'react-hook-form';

/**
 * Translates a validation error. The shared Zod schemas use i18n keys as messages
 * (`passwordTooShort`), so the same schema validates on the API and speaks both languages here.
 */
export function useFieldError(): (error: FieldError | undefined) => string | undefined {
  const t = useTranslations('auth.validation');
  return (error) => {
    if (!error?.message) {
      return undefined;
    }
    return t.has(error.message) ? t(error.message) : t('invalid');
  };
}
