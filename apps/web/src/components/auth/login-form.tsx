'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useRouter } from '@/i18n/navigation';
import { homePathFor, login } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import { type LoginInput, LoginSchema } from '@docubot/shared';

import { FormAlert } from './form-alert';
import { PasswordInput } from './password-input';
import { type ServerErrorKey, serverErrorKey } from './server-error';
import { useFieldError } from './use-field-error';

/** Log-in form: lands on the dashboard, or on onboarding while it is unfinished. */
export function LoginForm() {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const api = useApiClient();
  const router = useRouter();
  const [serverError, setServerError] = useState<ServerErrorKey | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(LoginSchema), mode: 'onTouched' });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      router.replace(homePathFor(await login(api, values)));
    } catch (error) {
      setServerError(serverErrorKey(error));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      {serverError ? <FormAlert>{t(`errors.${serverError}`)}</FormAlert> : null}
      <FormField label={t('emailLabel')} error={fieldError(errors.email)}>
        <Input type="email" autoComplete="email" inputMode="email" {...register('email')} />
      </FormField>
      <FormField label={t('passwordLabel')} error={fieldError(errors.password)}>
        <PasswordInput autoComplete="current-password" {...register('password')} />
      </FormField>
      <Button type="submit" loading={isSubmitting} className="mt-1 w-full">
        {t('login')}
      </Button>
    </form>
  );
}
