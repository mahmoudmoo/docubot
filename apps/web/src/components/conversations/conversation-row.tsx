'use client';

import { Globe, FlaskConical } from 'lucide-react';
import { useFormatter, useNow, useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '@docubot/shared';

/** Badge status of a conversation: negative feedback outranks "answered". */
export function statusOf(summary: Pick<ConversationSummary, 'status' | 'hasNegativeFeedback'>) {
  if (summary.status === 'UNANSWERED') return 'unanswered' as const;
  return summary.hasNegativeFeedback ? ('negative' as const) : ('answered' as const);
}

export function StatusBadge({
  summary,
}: {
  summary: Pick<ConversationSummary, 'status' | 'hasNegativeFeedback'>;
}) {
  const t = useTranslations('conversations.status');
  const status = statusOf(summary);
  return <Badge status={status}>{t(status)}</Badge>;
}

export function SourceIcon({ source }: { source: ConversationSummary['source'] }) {
  const t = useTranslations('conversations.source');
  const Icon = source === 'WIDGET' ? Globe : FlaskConical;
  return (
    <span title={t(source)} className="inline-flex">
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{t(source)}</span>
    </span>
  );
}

/** Localised "2 min ago" / "منذ دقيقتين"; the machine-readable time stays in `dateTime`. */
export function RelativeTime({ value, className }: { value: string; className?: string }) {
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  return (
    <time dateTime={value} className={className}>
      {format.relativeTime(new Date(value), { now, style: 'short' })}
    </time>
  );
}

export interface ConversationRowProps {
  conversation: ConversationSummary;
  selected: boolean;
  onSelect: (id: string) => void;
}

/**
 * One row of the master list. The question keeps its own direction (`<bdi>`), so an Arabic
 * question in the English dashboard (or the reverse) does not scramble the row. Text only.
 */
export function ConversationRow({ conversation, selected, onSelect }: ConversationRowProps) {
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => {
          onSelect(conversation.id);
        }}
        className={cn(
          'focus-visible:ring-ring flex w-full flex-col gap-1 px-4 py-3 text-start transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
          selected ? 'bg-primary-soft/60' : 'hover:bg-muted/60',
        )}
      >
        <span className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5">
            <SourceIcon source={conversation.source} />
            <span>
              {conversation.displayNumber}
              {conversation.language ? ` · ${conversation.language.toUpperCase()}` : ''}
            </span>
          </span>
          <RelativeTime value={conversation.lastMessageAt} className="shrink-0" />
        </span>
        <span className="truncate text-sm">
          <bdi>{conversation.firstQuestion}</bdi>
        </span>
        <span>
          <StatusBadge summary={conversation} />
        </span>
      </button>
    </li>
  );
}
