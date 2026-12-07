'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { FormAlert } from '@/components/auth/form-alert';
import { PasswordInput } from '@/components/auth/password-input';
import { useFieldError } from '@/components/auth/use-field-error';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { useToast } from '@/components/ui/toast';
import { changePassword } from '@/lib/api/account';
import { ApiRequestError } from '@/lib/api/client';
import { useApiClient } from '@/lib/api/use-api-client';
import {
  type ChangePasswordFormValues,
  ChangePasswordFormSchema,
  ErrorCode,
} from '@docubot/shared';

import { PasswordStrengthMeter } from './password-strength-meter';

/**
 * The change-password form. Mounted only while the dialog is open, so every opening starts
 * empty (no password lingers in memory or in the DOM after closing).
 */
export function ChangePasswordDialog({ onDone }: { onDone: () => void }) {
  const t = useTranslations('settings.password');
  const fieldError = useFieldError('settings.validation');
  const api = useApiClient();
  const toast = useToast();
  const [alert, setAlert] = useState<'tooManyAttempts' | 'generic' | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(ChangePasswordFormSchema),
    mode: 'onTouched',
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPassword = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setAlert(null);
    try {
      await changePassword(api, { currentPassword, newPassword });
      toast.show(t('saved'));
      onDone();
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === ErrorCode.INVALID_CURRENT_PASSWORD) {
        setError('currentPassword', { message: 'invalidCurrent' });
      } else if (error instanceof ApiRequestError && error.code === ErrorCode.PASSWORD_UNCHANGED) {
        setError('newPassword', { message: 'unchanged' });
      } else {
        setAlert(
          error instanceof ApiRequestError && error.status === 429 ? 'tooManyAttempts' : 'generic',
        );
      }
    }
  });

  const serverMessage = (error: { message?: string | undefined } | undefined) =>
    error?.message === 'invalidCurrent' || error?.message === 'unchanged'
      ? t(`errors.${error.message}`)
      : fieldError(error as Parameters<typeof fieldError>[0]);

  return (
    <DialogContent title={t('title')} description={t('description')}>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        {alert ? <FormAlert>{t(`errors.${alert}`)}</FormAlert> : null}
        <FormField label={t('currentLabel')} error={serverMessage(errors.currentPassword)}>
          <PasswordInput autoComplete="current-password" {...register('currentPassword')} />
        </FormField>
        <div className="flex flex-col gap-2">
          <FormField
            label={t('newLabel')}
            hint={t('hint')}
            error={serverMessage(errors.newPassword)}
          >
            <PasswordInput autoComplete="new-password" {...register('newPassword')} />
          </FormField>
          <PasswordStrengthMeter password={newPassword} />
        </div>
        <FormField label={t('confirmLabel')} error={serverMessage(errors.confirmPassword)}>
          <PasswordInput autoComplete="new-password" {...register('confirmPassword')} />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting}>
            {t('submit')}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
