'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { ConversationFilter, ConversationSummary } from '@docubot/shared';

import { ConversationRow } from './conversation-row';

import type { useConversationList } from './use-conversations';

export interface ConversationListProps {
  filter: ConversationFilter;
  query: ReturnType<typeof useConversationList>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The master list. Pages load as the sentinel at the bottom scrolls into view; the "Load more"
 * button does the same for keyboard users and browsers without IntersectionObserver.
 */
export function ConversationList({ filter, query, selectedId, onSelect }: ConversationListProps) {
  const t = useTranslations('conversations');
  const sentinel = useRef<HTMLLIElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
        void fetchNextPage();
      }
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3 p-4" role="status" aria-label={t('loading')}>
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="p-4">
        <ErrorState
          title={t('listError')}
          retryLabel={t('retry')}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const items: ConversationSummary[] = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <div className="p-4">
        <EmptyState title={t(`empty.${filter}.title`)} description={t(`empty.${filter}.body`)} />
      </div>
    );
  }

  return (
    <>
      <ul className="divide-border divide-y" aria-label={t('listLabel')}>
        {items.map((conversation) => (
          <ConversationRow
            key={conversation.id}
            conversation={conversation}
            selected={conversation.id === selectedId}
            onSelect={onSelect}
          />
        ))}
        <li ref={sentinel} aria-hidden="true" />
      </ul>
      {hasNextPage ? (
        <div className="border-border border-t p-3 text-center">
          <Button variant="ghost" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
