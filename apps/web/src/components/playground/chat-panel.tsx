'use client';

import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Feedback } from '@docubot/shared';

import { ChatInput } from './chat-input';
import { ChatMessageBubble } from './chat-message';

import type { ChatMessage } from './use-playground-chat';

/** How close to the bottom (px) still counts as "at the bottom" for auto-scroll. */
export const STICK_TO_BOTTOM_PX = 48;

export interface ChatPanelProps {
  messages: readonly ChatMessage[];
  /** An answer is streaming: input disabled. */
  busy: boolean;
  /** The previous conversation is being loaded. */
  loading?: boolean;
  onSend: (question: string) => void;
  onRetry: (key: string) => void;
  onRate: (key: string, feedback: Feedback) => void;
  className?: string;
}

/**
 * Reusable chat surface (Playground now, the widget preview later): a message list anchored to
 * the bottom and the question box. New text scrolls the list down unless the reader scrolled up
 * to read something earlier — yanking them back on every token would make that impossible.
 */
export function ChatPanel({
  messages,
  busy,
  loading = false,
  onSend,
  onRetry,
  onRate,
  className,
}: ChatPanelProps) {
  const t = useTranslations('playground.chat');
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && stickToBottom.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages]);

  return (
    <section
      aria-label={t('label')}
      className={cn('bg-background border-border flex flex-col rounded-lg border', className)}
    >
      <div
        ref={listRef}
        data-testid="chat-scroll"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
        onScroll={(event) => {
          const list = event.currentTarget;
          stickToBottom.current =
            list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_TO_BOTTOM_PX;
        }}
      >
        {loading ? (
          <div className="mt-auto flex flex-col gap-3" role="status" aria-label={t('restoring')}>
            <Skeleton className="ms-auto h-10 w-1/3" />
            <Skeleton className="h-16 w-2/3" />
          </div>
        ) : messages.length === 0 ? (
          <p className="text-muted-foreground m-auto max-w-xs text-center text-sm">{t('empty')}</p>
        ) : (
          // `mt-auto` anchors a short conversation to the bottom, next to the input.
          <div role="log" className="mt-auto">
            <ol className="flex flex-col gap-4">
              {messages.map((message) => (
                <ChatMessageBubble
                  key={message.key}
                  message={message}
                  onRetry={onRetry}
                  onRate={onRate}
                />
              ))}
            </ol>
          </div>
        )}
      </div>
      <ChatInput busy={busy || loading} onSend={onSend} />
    </section>
  );
}
