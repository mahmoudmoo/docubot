'use client';

import { type LucideIcon, RotateCcw, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import { type Feedback, isolateLtrRuns } from '@docubot/shared';

import type { ChatMessage } from './use-playground-chat';

export interface ChatMessageBubbleProps {
  message: ChatMessage;
  onRetry: (key: string) => void;
  onRate: (key: string, feedback: Feedback) => void;
}

function FeedbackButton({
  icon: Icon,
  label,
  pressed,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'focus-visible:ring-ring inline-flex size-11 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none sm:size-8',
        pressed ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-background',
      )}
    >
      <Icon className="size-4" aria-hidden="true" fill={pressed ? 'currentColor' : 'none'} />
    </button>
  );
}

/**
 * One chat bubble. Its `dir` follows the message's own language, not the UI locale, so an
 * Arabic answer reads right-to-left inside the English dashboard and vice versa. Text is
 * rendered as plain React text (never as HTML): answers quote uploaded documents, which anyone
 * with upload rights controls, so markup in them must not execute.
 */
export function ChatMessageBubble({ message, onRetry, onRate }: ChatMessageBubbleProps) {
  const t = useTranslations('playground.chat');
  const dir = message.language === 'ar' ? 'rtl' : 'ltr';

  if (message.role === 'user') {
    return (
      <li className="flex justify-end">
        <p
          dir={dir}
          lang={message.language}
          className="bg-primary text-primary-foreground max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap"
        >
          <span className="sr-only">{t('you')}: </span>
          {isolateLtrRuns(message.text)}
        </p>
      </li>
    );
  }

  if (message.status === 'error') {
    return (
      <li className="flex justify-start">
        <div
          role="alert"
          className="flex max-w-[85%] flex-col items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm"
        >
          {message.text ? (
            <p dir={dir} lang={message.language} className="whitespace-pre-wrap">
              {isolateLtrRuns(message.text)}
            </p>
          ) : null}
          <p className="text-red-800">{t(`errors.${message.failure ?? 'NETWORK'}`)}</p>
          <button
            type="button"
            onClick={() => {
              onRetry(message.key);
            }}
            className="focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 font-medium text-red-800 hover:bg-red-100 focus-visible:ring-2 focus-visible:outline-none sm:min-h-8"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {t('retry')}
          </button>
        </div>
      </li>
    );
  }

  const waiting = message.status === 'streaming' && message.text === '';
  return (
    <li className="flex justify-start">
      <div
        dir={dir}
        lang={message.language}
        aria-busy={message.status === 'streaming'}
        className="bg-muted max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm"
      >
        <span className="sr-only">{t('bot')}: </span>
        {waiting ? (
          <span role="status" aria-label={t('typing')} className="flex gap-1 py-1.5">
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                className="bg-muted-foreground size-1.5 animate-bounce rounded-full"
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </span>
        ) : (
          <p className="whitespace-pre-wrap">{isolateLtrRuns(message.text)}</p>
        )}
        {message.sources.length > 0 ? (
          <p className="text-muted-foreground mt-1.5 text-xs" data-testid="message-source">
            {t(`sourceLabel.${message.language}`)}{' '}
            {message.sources.map((source, index) => (
              <span key={source.documentId}>
                {index > 0 ? ', ' : null}
                <bdi>{source.documentName}</bdi>
              </span>
            ))}
          </p>
        ) : null}
        {message.messageId !== undefined ? (
          <div className="mt-1 flex gap-1">
            <FeedbackButton
              icon={ThumbsUp}
              label={t('helpful')}
              pressed={message.feedback === 'UP'}
              onClick={() => {
                onRate(message.key, 'UP');
              }}
            />
            <FeedbackButton
              icon={ThumbsDown}
              label={t('notHelpful')}
              pressed={message.feedback === 'DOWN'}
              onClick={() => {
                onRate(message.key, 'DOWN');
              }}
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}
