'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type SyntheticEvent, useId, useState } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/client';
import { createTextDocument } from '@/lib/api/documents';
import { useApiClient } from '@/lib/api/use-api-client';
import {
  type Document,
  FAQ_ANSWER_MAX,
  FAQ_ANSWER_MIN,
  FAQ_QUESTION_MAX,
  FAQ_QUESTION_MIN,
  MAX_DOCUMENTS_PER_WORKSPACE,
} from '@docubot/shared';

import { DOCUMENTS_QUERY_KEY } from './use-documents';

type FieldError = 'tooShort' | 'tooLong' | null;

function check(value: string, min: number, max: number): FieldError {
  const length = value.trim().length;
  return length < min ? 'tooShort' : length > max ? 'tooLong' : null;
}

/**
 * Inline "Add text / FAQ" card above the table. Validates with the API's own limits before
 * sending, then shows the new source (processing) in the table, toasts, resets and closes.
 */
export function AddTextCard({
  onClose,
  initialQuestion = '',
  bare = false,
}: {
  onClose: () => void;
  /** Pre-fills the question (e.g. from an unanswered conversation). */
  initialQuestion?: string;
  /** No card chrome, for use inside a dialog. */
  bare?: boolean;
}) {
  const t = useTranslations('kb.addForm');
  const api = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const headingId = useId();
  const [question, setQuestion] = useState(initialQuestion);
  const [answer, setAnswer] = useState('');
  const [errors, setErrors] = useState<{ question: FieldError; answer: FieldError }>({
    question: null,
    answer: null,
  });

  const save = useMutation<Document, Error, { question: string; answer: string }>({
    mutationFn: (entry) => createTextDocument(api, entry),
    onSuccess: (created) => {
      queryClient.setQueryData<Document[]>(DOCUMENTS_QUERY_KEY, (current) => [
        created,
        ...(current ?? []),
      ]);
      void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });
      toast.show(t('saved'));
      setQuestion('');
      setAnswer('');
      onClose();
    },
  });

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const next = {
      question: check(question, FAQ_QUESTION_MIN, FAQ_QUESTION_MAX),
      answer: check(answer, FAQ_ANSWER_MIN, FAQ_ANSWER_MAX),
    };
    setErrors(next);
    if (next.question === null && next.answer === null) {
      save.mutate({ question: question.trim(), answer: answer.trim() });
    }
  };

  const message = (error: FieldError, min: number, max: number) =>
    error === null ? undefined : t(`errors.${error}`, { min, max });
  const failure =
    save.error instanceof ApiRequestError && save.error.code === 'DOCUMENT_LIMIT_REACHED'
      ? t('errors.limit', { max: MAX_DOCUMENTS_PER_WORKSPACE })
      : save.isError
        ? t('errors.generic')
        : null;

  return (
    <Card className={bare ? 'border-0 p-0 shadow-none' : undefined}>
      <form
        noValidate
        aria-labelledby={headingId}
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        <h2 id={headingId} className="sr-only">
          {t('title')}
        </h2>
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        <FormField
          label={t('question')}
          error={message(errors.question, FAQ_QUESTION_MIN, FAQ_QUESTION_MAX)}
          required
        >
          <Input
            value={question}
            onChange={(event) => {
              setQuestion(event.target.value);
            }}
            placeholder={t('questionPlaceholder')}
          />
        </FormField>
        <FormField
          label={t('answer')}
          error={message(errors.answer, FAQ_ANSWER_MIN, FAQ_ANSWER_MAX)}
          required
        >
          <Textarea
            value={answer}
            onChange={(event) => {
              setAnswer(event.target.value);
            }}
          />
        </FormField>
        <div>
          <Button type="submit" loading={save.isPending}>
            {t('save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
