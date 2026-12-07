'use client';

import { ArrowLeft, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { type ConversationDetail, type ConversationMessage, isolateLtrRuns } from '@docubot/shared';

import { AddAnswerDialog } from './add-answer-dialog';
import { RelativeTime, SourceIcon, StatusBadge } from './conversation-row';

import type { useConversationDetail } from './use-conversations';

/** `mailto:` target for a stored email: the address stays readable, anything odd is escaped. */
export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}`;
}

/**
 * A message bubble. `dir` follows the message's own language, not the UI locale. Content is
 * rendered as React text only (visitors and documents control it, so it must never become
 * markup).
 */
function MessageBubble({ message }: { message: ConversationMessage }) {
  const t = useTranslations('conversations.detail');
  const chat = useTranslations('playground.chat');
  const dir = message.language === 'ar' ? 'rtl' : 'ltr';

  if (message.role === 'USER') {
    return (
      <li className="flex justify-end">
        <p
          dir={dir}
          lang={message.language ?? undefined}
          className="bg-primary text-primary-foreground max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap"
        >
          <span className="sr-only">{t('visitor')}: </span>
          {isolateLtrRuns(message.content)}
        </p>
      </li>
    );
  }
  return (
    <li className="flex justify-start">
      <div
        dir={dir}
        lang={message.language ?? undefined}
        className="bg-muted max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm"
      >
        <span className="sr-only">{t('bot')}: </span>
        <p className="whitespace-pre-wrap">{isolateLtrRuns(message.content)}</p>
        {message.sources.length > 0 ? (
          <p className="text-muted-foreground mt-1.5 text-xs" data-testid="message-source">
            {chat(`sourceLabel.${message.language ?? 'en'}`)}{' '}
            {message.sources.map((source, index) => (
              <span key={source.documentId}>
                {index > 0 ? ', ' : null}
                <bdi>{source.documentName}</bdi>
              </span>
            ))}
          </p>
        ) : null}
        {message.feedback !== 'NONE' ? (
          <p
            className="text-muted-foreground mt-1.5 flex items-center gap-1 text-xs"
            data-testid="message-feedback"
          >
            {message.feedback === 'UP' ? (
              <ThumbsUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ThumbsDown className="size-3.5 text-red-700" aria-hidden="true" />
            )}
            {t(message.feedback === 'UP' ? 'ratedUp' : 'ratedDown')}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function Loaded({ conversation }: { conversation: ConversationDetail }) {
  const t = useTranslations('conversations.detail');
  const [adding, setAdding] = useState(false);
  const needsAnswer = conversation.status === 'UNANSWERED' || conversation.hasNegativeFeedback;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">
          {t('title', { number: conversation.displayNumber })}
        </h2>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <SourceIcon source={conversation.source} />
          {conversation.language ? <span>{conversation.language.toUpperCase()} ·</span> : null}
          <RelativeTime value={conversation.lastMessageAt} />
        </p>
      </header>
      <div className="mt-1">
        <StatusBadge summary={conversation} />
      </div>
      <ol className="mt-4 flex flex-col gap-3" aria-label={t('messages')}>
        {conversation.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
      </ol>
      {conversation.leadEmail !== null ? (
        <p
          className="bg-warning-soft mt-4 rounded-md border border-orange-200 px-3.5 py-2.5 text-sm"
          data-testid="lead-note"
        >
          {t.rich('leadNote', {
            email: () => (
              <a
                href={mailtoHref(conversation.leadEmail ?? '')}
                className="text-foreground font-semibold underline underline-offset-2"
              >
                {conversation.leadEmail}
              </a>
            ),
          })}
        </p>
      ) : null}
      {needsAnswer ? (
        <div className="mt-4">
          <Button
            variant="secondary"
            onClick={() => {
              setAdding(true);
            }}
          >
            {t('addAnswer')}
          </Button>
          <AddAnswerDialog
            open={adding}
            onOpenChange={setAdding}
            question={conversation.firstQuestion}
          />
        </div>
      ) : null}
    </>
  );
}

export interface ConversationDetailPanelProps {
  query: ReturnType<typeof useConversationDetail>;
  /** Mobile only: returns to the list. */
  onBack: () => void;
}

/** The detail pane: skeleton, error with retry, or the transcript. */
export function ConversationDetailPanel({ query, onBack }: ConversationDetailPanelProps) {
  const t = useTranslations('conversations');
  return (
    <div>
      <Button variant="ghost" className="mb-3 -ms-2 md:hidden" onClick={onBack}>
        <DirectionalIcon icon={ArrowLeft} className="size-4" />
        {t('back')}
      </Button>
      {query.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="ms-auto h-10 w-2/3" />
          <Skeleton className="h-16 w-3/4" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title={t('detailError')}
          retryLabel={t('retry')}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Loaded conversation={query.data} />
      )}
    </div>
  );
}
