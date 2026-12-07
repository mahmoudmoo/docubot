'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useSyncExternalStore } from 'react';

import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  type ConversationCounts,
  type ConversationFilter,
  ConversationFilterSchema,
} from '@docubot/shared';

import { ConversationDetailPanel } from './conversation-detail';
import { ConversationList } from './conversation-list';
import {
  useConversationCounts,
  useConversationDetail,
  useConversationList,
} from './use-conversations';

const FILTERS: readonly ConversationFilter[] = ['all', 'unanswered', 'negative'];
/** Tailwind's `md` breakpoint: from here the list and the detail sit side by side. */
const DESKTOP_QUERY = '(min-width: 768px)';

function countOf(counts: ConversationCounts, filter: ConversationFilter): number {
  return filter === 'all'
    ? counts.all
    : filter === 'unanswered'
      ? counts.unanswered
      : counts.negative;
}

function subscribeToDesktop(onChange: () => void): () => void {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

/** Whether the list and the detail sit side by side. Server render and first paint: no. */
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/**
 * The Conversations page. The filter and the open conversation live in the URL
 * (`?filter=unanswered&c=<id>`), so a view can be shared and the back button walks through
 * the owner's steps. Below 768 px it is master → detail (one pane at a time); from 768 px
 * both panes show and the first conversation opens by itself.
 */
export function ConversationsView() {
  const t = useTranslations('conversations');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const parsedFilter = ConversationFilterSchema.safeParse(params.get('filter') ?? 'all');
  const filter = parsedFilter.success ? parsedFilter.data : 'all';
  const selectedId = params.get('c');

  const list = useConversationList(filter);
  const counts = useConversationCounts();

  const navigate = useCallback(
    (next: { filter: ConversationFilter; id: string | null }) => {
      const query = new URLSearchParams();
      if (next.filter !== 'all') query.set('filter', next.filter);
      if (next.id !== null) query.set('c', next.id);
      const search = query.toString();
      const href = search === '' ? pathname : `${pathname}?${search}`;
      router.push(href);
    },
    [pathname, router],
  );

  // Desktop shows the detail beside the list, so an empty pane would look broken: until the
  // owner picks one, the newest conversation is shown (without touching the URL, so Back
  // never has to step over a redirect).
  const desktop = useIsDesktop();
  const firstId = list.data?.pages[0]?.items[0]?.id ?? null;
  const openId = selectedId ?? (desktop ? firstId : null);
  const detail = useConversationDetail(openId);

  const options = FILTERS.map((value) => ({
    value,
    label:
      counts.data === undefined
        ? t(`filters.${value}`)
        : t('filters.withCount', {
            label: t(`filters.${value}`),
            count: countOf(counts.data, value),
          }),
  }));
  const showDetail = openId !== null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <Chips
        label={t('filters.label')}
        options={options}
        value={filter}
        onChange={(next) => {
          navigate({ filter: next, id: null });
        }}
      />
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card className={cn('overflow-hidden p-0', showDetail && 'hidden md:block')}>
          <ConversationList
            filter={filter}
            query={list}
            selectedId={openId}
            onSelect={(id) => {
              navigate({ filter, id });
            }}
          />
        </Card>
        <Card className={cn(!showDetail && 'hidden md:block')}>
          {showDetail ? (
            <ConversationDetailPanel
              query={detail}
              onBack={() => {
                navigate({ filter, id: null });
              }}
            />
          ) : (
            <p className="text-muted-foreground py-10 text-center text-sm">{t('selectPrompt')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
