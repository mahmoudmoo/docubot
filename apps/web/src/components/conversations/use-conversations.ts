'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { fetchConversation } from '@/lib/api/chat';
import { fetchConversationCounts, fetchConversations } from '@/lib/api/conversations';
import { useApiClient } from '@/lib/api/use-api-client';
import type { ConversationFilter } from '@docubot/shared';

export const CONVERSATIONS_QUERY_KEY = ['conversations'] as const;

/** Pages of the list for one filter; `fetchNextPage` follows the API's opaque cursor. */
export function useConversationList(filter: ConversationFilter) {
  const api = useApiClient();
  return useInfiniteQuery({
    queryKey: [...CONVERSATIONS_QUERY_KEY, 'list', filter],
    queryFn: ({ pageParam }) => fetchConversations(api, { filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Counts shown on the filter chips. Optional decoration: the page works without them. */
export function useConversationCounts() {
  const api = useApiClient();
  return useQuery({
    queryKey: [...CONVERSATIONS_QUERY_KEY, 'counts'],
    queryFn: () => fetchConversationCounts(api),
  });
}

export function useConversationDetail(id: string | null) {
  const api = useApiClient();
  return useQuery({
    queryKey: [...CONVERSATIONS_QUERY_KEY, 'detail', id],
    queryFn: () => fetchConversation(api, id ?? ''),
    enabled: id !== null,
  });
}
