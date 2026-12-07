import {
  type ConversationCounts,
  ConversationCountsSchema,
  type ConversationFilter,
  type ConversationList,
  ConversationListSchema,
} from '@docubot/shared';

import type { ApiClient } from './client';

/** One page of conversations of the caller's workspace, newest activity first. */
export async function fetchConversations(
  api: ApiClient,
  options: { filter: ConversationFilter; cursor?: string | undefined; limit?: number },
): Promise<ConversationList> {
  const query = new URLSearchParams({ filter: options.filter });
  if (options.cursor !== undefined) query.set('cursor', options.cursor);
  if (options.limit !== undefined) query.set('limit', String(options.limit));
  return ConversationListSchema.parse(await api.request(`/conversations?${query.toString()}`));
}

/** How many conversations each filter chip lists. */
export async function fetchConversationCounts(api: ApiClient): Promise<ConversationCounts> {
  return ConversationCountsSchema.parse(await api.request('/conversations/counts'));
}
