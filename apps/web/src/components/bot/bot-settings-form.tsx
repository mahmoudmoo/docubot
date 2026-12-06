'use client';

import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { ColorSwatchPicker } from '@/components/ui/color-swatch-picker';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  BOT_COLOR_PALETTE,
  DEFAULT_SIMILARITY_THRESHOLD,
  MAX_ALLOWED_DOMAINS,
  MAX_SUGGESTED_QUESTIONS,
  normalizeAllowedDomain,
  SIMILARITY_THRESHOLD_MAX,
  SIMILARITY_THRESHOLD_MIN,
  WELCOME_MESSAGE_MAX,
} from '@docubot/shared';

import {
  type BotErrors,
  type BotValues,
  contrastError,
  contrastRatio,
  paintableColor,
} from './bot-values';

export interface BotSettingsFormProps {
  values: BotValues;
  onChange: (patch: Partial<BotValues>) => void;
  /** Errors from the last save attempt (message keys under `widget.validation`). */
  errors?: BotErrors | undefined;
  /** `onboarding` shows the essentials; `widget` adds allowed domains and the advanced block. */
  variant: 'onboarding' | 'widget';
}

/**
 * The bot settings fields, shared by onboarding step 3 and the Widget page. Fully controlled:
 * the parent owns the draft so the live preview updates on every keystroke and the parent
 * decides when to save. Renders fields only (no `<form>`), so each host wires its own submit.
 */
export function BotSettingsForm({ values, onChange, errors = {}, variant }: BotSettingsFormProps) {
  const t = useTranslations('widget');
  const tv = useTranslations('widget.validation');
  const hintId = useId();
  const [domainDraft, setDomainDraft] = useState('');
  const [domainError, setDomainError] = useState<string>();

  const message = (key: string | undefined) => {
    if (!key) return undefined;
    if (key === 'colorLowContrast') return tv(key, { ratio: contrastRatio(values.color) });
    return tv.has(key) ? tv(key) : tv('invalid');
  };

  const colorMessage = message(errors.color ?? contrastError(values.color));
  const questions = values.suggestedQuestions;
  const palette = BOT_COLOR_PALETTE.map((value) => ({
    value,
    label: t(`form.colors.${value}`),
  }));
  const inPalette = (BOT_COLOR_PALETTE as readonly string[]).includes(values.color.toUpperCase());

  const setQuestion = (index: number, value: string) => {
    onChange({
      suggestedQuestions: questions.map((question, i) => (i === index ? value : question)),
    });
  };

  const addDomain = () => {
    if (domainDraft.trim() === '') return;
    const host = normalizeAllowedDomain(domainDraft);
    if (host === null) {
      setDomainError('domainInvalid');
      return;
    }
    setDomainError(undefined);
    setDomainDraft('');
    if (!values.allowedDomains.includes(host)) {
      onChange({ allowedDomains: [...values.allowedDomains, host] });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <FormField label={t('form.nameLabel')} error={message(errors.name)} required>
        <Input
          value={values.name}
          maxLength={80}
          autoComplete="off"
          dir="auto"
          onChange={(event) => {
            onChange({ name: event.target.value });
          }}
        />
      </FormField>

      <FormField
        label={t('form.welcomeLabel')}
        hint={t('form.welcomeHint')}
        error={message(errors.welcomeMessage)}
        required
      >
        <Textarea
          value={values.welcomeMessage}
          rows={4}
          maxLength={WELCOME_MESSAGE_MAX + 100}
          dir="auto"
          onChange={(event) => {
            onChange({ welcomeMessage: event.target.value });
          }}
        />
      </FormField>

      <div className="flex flex-col gap-2">
        <p className="text-foreground text-sm font-medium">{t('form.colorLabel')}</p>
        <ColorSwatchPicker
          label={t('form.colorLabel')}
          options={palette}
          value={values.color.toUpperCase()}
          onChange={(color) => {
            onChange({ color });
          }}
        />
        <FormField
          label={t('form.colorCustom')}
          hint={t('form.colorCustomHint')}
          error={colorMessage}
        >
          <Input
            value={values.color}
            maxLength={7}
            dir="ltr"
            spellCheck={false}
            autoComplete="off"
            placeholder="#1E3A8A"
            className="max-w-40 font-mono"
            data-custom={inPalette ? undefined : 'true'}
            style={{
              borderInlineStartWidth: 6,
              borderInlineStartColor: paintableColor(values.color),
            }}
            onChange={(event) => {
              onChange({ color: event.target.value });
            }}
          />
        </FormField>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-foreground text-sm font-medium">{t('form.questionsLabel')}</legend>
        <p id={hintId} className="text-muted-foreground text-xs">
          {t('form.questionsHint', { max: MAX_SUGGESTED_QUESTIONS })}
        </p>
        {questions.map((question, index) => {
          const n = index + 1;
          return (
            // Rows are positional (no stable id): the index is the identity here.
            <div key={index} className="flex items-center gap-2">
              <Input
                aria-label={t('form.questionLabel', { n })}
                aria-describedby={hintId}
                value={question}
                dir="auto"
                maxLength={120}
                onChange={(event) => {
                  setQuestion(index, event.target.value);
                }}
              />
              <Button
                variant="ghost"
                aria-label={t('form.removeQuestion', { n })}
                onClick={() => {
                  onChange({ suggestedQuestions: questions.filter((_, i) => i !== index) });
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        })}
        {errors.suggestedQuestions ? (
          <p role="alert" className="text-danger text-xs">
            {message(errors.suggestedQuestions)}
          </p>
        ) : null}
        <div>
          <Button
            variant="secondary"
            disabled={questions.length >= MAX_SUGGESTED_QUESTIONS}
            onClick={() => {
              onChange({ suggestedQuestions: [...questions, ''] });
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('form.addQuestion')}
          </Button>
        </div>
      </fieldset>

      {variant === 'widget' ? (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${hintId}-domain`}>{t('form.domainsLabel')}</Label>
            <p className="text-muted-foreground text-xs">{t('form.domainsHint')}</p>
            {values.allowedDomains.length > 0 ? (
              <ul aria-label={t('form.domainsListLabel')} className="flex flex-wrap gap-2">
                {values.allowedDomains.map((domain) => (
                  <li
                    key={domain}
                    className="border-border bg-muted flex items-center gap-1 rounded-full border ps-3 text-sm"
                  >
                    <span dir="ltr">{domain}</span>
                    <button
                      type="button"
                      aria-label={t('form.removeDomain', { domain })}
                      className="focus-visible:ring-ring rounded-full p-1.5 focus-visible:ring-2 focus-visible:outline-none"
                      onClick={() => {
                        onChange({
                          allowedDomains: values.allowedDomains.filter((d) => d !== domain),
                        });
                      }}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex items-start gap-2">
              <Input
                id={`${hintId}-domain`}
                value={domainDraft}
                dir="ltr"
                placeholder={t('form.domainPlaceholder')}
                aria-label={t('form.domainInputLabel')}
                aria-invalid={domainError ? true : undefined}
                disabled={values.allowedDomains.length >= MAX_ALLOWED_DOMAINS}
                onChange={(event) => {
                  setDomainDraft(event.target.value);
                  setDomainError(undefined);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault();
                    addDomain();
                  }
                }}
              />
              <Button
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                disabled={values.allowedDomains.length >= MAX_ALLOWED_DOMAINS}
                onClick={addDomain}
              >
                {t('form.addDomain')}
              </Button>
            </div>
            {domainError || errors.allowedDomains ? (
              <p role="alert" className="text-danger text-xs">
                {message(domainError ?? errors.allowedDomains)}
              </p>
            ) : null}
          </div>

          <details className="border-border rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t('form.advanced')}</summary>
            <div className="mt-3 flex flex-col gap-2">
              <Label htmlFor={`${hintId}-threshold`}>
                {t('form.thresholdLabel')}:{' '}
                <span dir="ltr" data-testid="threshold-value">
                  {values.similarityThreshold.toFixed(2)}
                </span>
              </Label>
              <input
                id={`${hintId}-threshold`}
                type="range"
                min={SIMILARITY_THRESHOLD_MIN}
                max={SIMILARITY_THRESHOLD_MAX}
                step={0.05}
                value={values.similarityThreshold}
                aria-describedby={`${hintId}-threshold-help`}
                className="accent-primary w-full"
                onChange={(event) => {
                  onChange({ similarityThreshold: Number(event.target.value) });
                }}
              />
              <p id={`${hintId}-threshold-help`} className="text-muted-foreground text-xs">
                {t('form.thresholdHelp', { default: DEFAULT_SIMILARITY_THRESHOLD.toFixed(2) })}
              </p>
              {errors.similarityThreshold ? (
                <p role="alert" className="text-danger text-xs">
                  {message(errors.similarityThreshold)}
                </p>
              ) : null}
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}
