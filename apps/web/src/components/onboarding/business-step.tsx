'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';

import { useFieldError } from '@/components/auth/use-field-error';
import { FormField } from '@/components/ui/form-field';
import { Input, Select } from '@/components/ui/input';
import { useApiClient } from '@/lib/api/use-api-client';
import { updateWorkspace } from '@/lib/api/workspace';
import {
  type BusinessDetailsFormValues,
  type BusinessDetailsInput,
  BusinessDetailsSchema,
  type DefaultLanguage,
} from '@docubot/shared';

import type { StepProps } from './steps';

const LANGUAGES: readonly DefaultLanguage[] = ['AUTO', 'AR', 'EN'];

/** Step 1: company name, website and the language the bot answers in by default. */
export function BusinessStep({ workspace, formId, onContinue }: StepProps) {
  const t = useTranslations('onboarding.business');
  const fieldError = useFieldError('onboarding.validation');
  const api = useApiClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BusinessDetailsFormValues, unknown, BusinessDetailsInput>({
    resolver: zodResolver(BusinessDetailsSchema),
    mode: 'onTouched',
    defaultValues: {
      name: workspace.name ?? '',
      website: workspace.website ?? '',
      defaultLanguage: workspace.defaultLanguage,
    },
  });

  const onSubmit = handleSubmit((values) => onContinue(() => updateWorkspace(api, values)));

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      className="flex flex-col gap-4"
    >
      <FormField label={t('nameLabel')} error={fieldError(errors.name)} required>
        <Input autoComplete="organization" {...register('name')} />
      </FormField>
      <FormField
        label={t('websiteLabel')}
        hint={t('websiteHint')}
        error={fieldError(errors.website)}
      >
        <Input
          type="text"
          inputMode="url"
          autoComplete="url"
          dir="ltr"
          placeholder="smilecare.example"
          {...register('website')}
        />
      </FormField>
      <FormField label={t('languageLabel')} error={fieldError(errors.defaultLanguage)}>
        <Select {...register('defaultLanguage')}>
          {LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {t(`languages.${language}`)}
            </option>
          ))}
        </Select>
      </FormField>
    </form>
  );
}
