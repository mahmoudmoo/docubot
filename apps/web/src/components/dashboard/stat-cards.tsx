import { useFormatter, useTranslations } from 'next-intl';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { StatsOverview, StatsRange } from '@docubot/shared';

interface StatCardProps {
  label: string;
  value: string;
  note: string;
}

function StatCard({ label, value, note }: StatCardProps) {
  return (
    <Card className="flex flex-col gap-1 px-4 py-4">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{value}</p>
      <p className="text-muted-foreground text-xs">{note}</p>
    </Card>
  );
}

/** Four placeholders with the cards' footprint, so the page does not jump when data arrives. */
export function StatCardsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="flex flex-col gap-2 px-4 py-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-3 w-32" />
        </Card>
      ))}
    </div>
  );
}

/** The four headline numbers. Numbers and percentages are formatted for the active locale. */
export function StatCards({ stats, range }: { stats: StatsOverview; range: StatsRange }) {
  const t = useTranslations('dashboard');
  const format = useFormatter();
  const number = (value: number) => format.number(value);

  const { conversations, messagesAnswered, unanswered, documents } = stats;
  const conversationsNote =
    conversations.changePct === null
      ? t('notes.noComparison')
      : t('notes.change', {
          pct: format.number(conversations.changePct / 100, {
            style: 'percent',
            signDisplay: 'exceptZero',
          }),
          range,
        });
  const answersNote =
    messagesAnswered.value === 0
      ? t('notes.noAnswers')
      : t('notes.fromDocuments', { pct: messagesAnswered.fromDocumentsPct / 100 });
  const unansweredNote =
    unanswered.value === 0
      ? t('notes.noneUnanswered')
      : t('notes.leftEmail', { count: unanswered.withLead });

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        label={t('cards.conversations')}
        value={number(conversations.value)}
        note={conversationsNote}
      />
      <StatCard
        label={t('cards.messagesAnswered')}
        value={number(messagesAnswered.value)}
        note={answersNote}
      />
      <StatCard
        label={t('cards.unanswered')}
        value={number(unanswered.value)}
        note={unansweredNote}
      />
      <StatCard
        label={t('cards.documents')}
        value={number(documents.value)}
        note={t('notes.chunks', { count: documents.chunks })}
      />
    </div>
  );
}
