'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';

import { useFieldError } from '@/components/auth/use-field-error';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import {
  type DefaultLanguage,
  type FallbackMode,
  UpdateWorkspaceSchema,
  type Workspace,
} from '@docubot/shared';

import { useUpdateWorkspace } from './use-settings';

const LANGUAGES: readonly DefaultLanguage[] = ['AUTO', 'AR', 'EN'];
const FALLBACKS: readonly FallbackMode[] = ['ASK_EMAIL', 'SAY_ONLY'];

/** The three editable fields; all required here, unlike the partial `PATCH /workspace` body. */
const FormSchema = UpdateWorkspaceSchema.pick({
  name: true,
  defaultLanguage: true,
  fallbackMode: true,
}).required();
interface FormValues {
  name: string;
  defaultLanguage: DefaultLanguage;
  fallbackMode: FallbackMode;
}

/** Company name and answer behaviour. Save stays disabled until something changed. */
export function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const t = useTranslations('settings.workspace');
  const fieldError = useFieldError('settings.validation');
  const toast = useToast();
  const router = useRouter();
  const update = useUpdateWorkspace();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues, unknown, FormValues>({
    resolver: zodResolver(FormSchema),
    mode: 'onTouched',
    defaultValues: {
      name: workspace.name ?? '',
      defaultLanguage: workspace.defaultLanguage,
      fallbackMode: workspace.fallbackMode,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync(values);
      reset({
        name: saved.name ?? '',
        defaultLanguage: saved.defaultLanguage,
        fallbackMode: saved.fallbackMode,
      });
      toast.show(t('saved'));
      // The sidebar shows the workspace name and is rendered on the server: ask it to refresh.
      router.refresh();
    } catch {
      toast.show(t('saveFailed'), 'error');
    }
  });

  return (
    <Card aria-labelledby="settings-workspace-title">
      <CardTitle id="settings-workspace-title">{t('title')}</CardTitle>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        <FormField label={t('nameLabel')} error={fieldError(errors.name)}>
          <Input autoComplete="organization" dir="auto" {...register('name')} />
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
        <FormField label={t('fallbackLabel')} error={fieldError(errors.fallbackMode)}>
          <Select {...register('fallbackMode')}>
            {FALLBACKS.map((mode) => (
              <option key={mode} value={mode}>
                {t(`fallback.${mode}`)}
              </option>
            ))}
          </Select>
        </FormField>
        <div>
          <Button type="submit" loading={update.isPending} disabled={!isDirty}>
            {t('save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
