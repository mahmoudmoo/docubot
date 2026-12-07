'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { Chips } from '@/components/ui/chips';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Link } from '@/i18n/navigation';
import type { StatsRange } from '@docubot/shared';

import { AttentionCard, AttentionSkeleton } from './attention-card';
import { StatCards, StatCardsSkeleton } from './stat-cards';
import { TopQuestionsCard, TopQuestionsSkeleton } from './top-questions-card';
import { useStatsOverview } from './use-stats';

const RANGES: readonly StatsRange[] = ['7d', '30d'];

/**
 * The dashboard home: how the bot did in the last 7 or 30 days. A workspace with no
 * conversation in this period or the one before it is new, so it gets a hint to try the bot
 * instead of a wall of zeros.
 */
export function DashboardView() {
  const t = useTranslations('dashboard');
  const [range, setRange] = useState<StatsRange>('7d');
  const query = useStatsOverview(range);
  const stats = query.data;
  const isNew = stats?.conversations.value === 0 && stats.conversations.changePct === null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <Chips
          label={t('rangeLabel')}
          options={RANGES.map((value) => ({ value, label: t(`range.${value}`) }))}
          value={range}
          onChange={setRange}
        />
      </div>

      {query.isError ? (
        <ErrorState
          title={t('error.title')}
          retryLabel={t('error.retry')}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : stats === undefined ? (
        <div role="status" aria-label={t('title')} className="flex flex-col gap-4">
          <StatCardsSkeleton />
          <div className="grid gap-4 lg:grid-cols-2">
            <TopQuestionsSkeleton />
            <AttentionSkeleton />
          </div>
        </div>
      ) : isNew ? (
        <EmptyState
          title={t('empty.title')}
          description={t('empty.description')}
          action={
            <Link href="/playground" className={buttonVariants({ variant: 'primary' })}>
              {t('empty.cta')}
            </Link>
          }
        />
      ) : (
        <>
          <StatCards stats={stats} range={range} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <TopQuestionsCard questions={stats.topQuestions} />
            <AttentionCard items={stats.attention} />
          </div>
        </>
      )}
    </div>
  );
}
