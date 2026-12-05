'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useRouter } from '@/i18n/navigation';
import { signup } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import { type SignupInput, SignupSchema } from '@docubot/shared';

import { FormAlert } from './form-alert';
import { PasswordInput } from './password-input';
import { type ServerErrorKey, serverErrorKey } from './server-error';
import { useFieldError } from './use-field-error';

/** Sign-up form: validated with the shared schema, then straight into onboarding. */
export function SignupForm() {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const api = useApiClient();
  const router = useRouter();
  const [serverError, setServerError] = useState<ServerErrorKey | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({ resolver: zodResolver(SignupSchema), mode: 'onTouched' });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await signup(api, values);
      router.replace('/onboarding');
    } catch (error) {
      setServerError(serverErrorKey(error));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
      {serverError ? <FormAlert>{t(`errors.${serverError}`)}</FormAlert> : null}
      <FormField label={t('nameLabel')} error={fieldError(errors.name)}>
        <Input autoComplete="name" {...register('name')} />
      </FormField>
      <FormField label={t('workEmailLabel')} error={fieldError(errors.email)}>
        <Input type="email" autoComplete="email" inputMode="email" {...register('email')} />
      </FormField>
      <FormField
        label={t('passwordLabel')}
        hint={t('passwordHint')}
        error={fieldError(errors.password)}
      >
        <PasswordInput autoComplete="new-password" {...register('password')} />
      </FormField>
      <Button type="submit" loading={isSubmitting} className="mt-1 w-full">
        {t('createAccount')}
      </Button>
    </form>
  );
}
