import { useFormatter, useTranslations } from 'next-intl';

import { Card, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { StatsOverview } from '@docubot/shared';

export function TopQuestionsSkeleton() {
  return (
    <Card aria-hidden="true" className="flex flex-col gap-3">
      <Skeleton className="h-5 w-32" />
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </Card>
  );
}

/**
 * Most asked questions. Each question keeps its own text direction (`<bdi>`), so an Arabic
 * question inside the English dashboard (or the reverse) does not scramble the row.
 */
export function TopQuestionsCard({ questions }: { questions: StatsOverview['topQuestions'] }) {
  const t = useTranslations('dashboard');
  const format = useFormatter();
  return (
    <Card>
      <CardTitle>{t('topQuestions.title')}</CardTitle>
      {questions.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('topQuestions.empty')}</p>
      ) : (
        <ol aria-label={t('topQuestions.title')} className="divide-border divide-y">
          {questions.map((question) => (
            <li
              key={question.text}
              className="flex items-center justify-between gap-4 py-2.5 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">
                <bdi>{question.text}</bdi>
              </span>
              <span
                className="text-primary-hover shrink-0 font-medium tabular-nums"
                aria-label={t('topQuestions.count', { count: question.count })}
              >
                {format.number(question.count)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
