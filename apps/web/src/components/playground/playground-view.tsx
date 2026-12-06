'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { ChatPanel } from './chat-panel';
import { RetrievalPanel } from './retrieval-panel';
import { usePlaygroundChat } from './use-playground-chat';

const EXAMPLES = ['example1', 'example2', 'example3'] as const;

/**
 * The Playground page: the owner chats with their own bot (answers stream in token by token)
 * and, next to the chat, sees which chunks were retrieved for the last question and how similar
 * they were. On narrow screens the retrieval panel stacks under the chat.
 */
export function PlaygroundView() {
  const t = useTranslations('playground');
  const chat = usePlaygroundChat();
  const [showDetails, setShowDetails] = useState(true);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t('hint')}{' '}
            {EXAMPLES.map((key, index) => (
              <span key={key}>
                {index > 0 ? ' · ' : null}
                <bdi>{t(key)}</bdi>
              </span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            aria-expanded={showDetails}
            aria-controls="retrieval-details"
            onClick={() => {
              setShowDetails((shown) => !shown);
            }}
          >
            {t(showDetails ? 'hideDetails' : 'showDetails')}
          </Button>
          <Button variant="secondary" onClick={chat.clear}>
            {t('clear')}
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ChatPanel
          className="h-[min(70vh,40rem)] min-h-96"
          messages={chat.messages}
          busy={chat.streaming}
          loading={chat.restoring}
          onSend={(question) => void chat.send(question)}
          onRetry={chat.retry}
          onRate={chat.rate}
        />
        <div id="retrieval-details" hidden={!showDetails}>
          <RetrievalPanel retrieval={chat.retrieval} />
        </div>
      </div>
    </div>
  );
}
