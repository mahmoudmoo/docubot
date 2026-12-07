import { http, HttpResponse } from 'msw';

import type {
  ConversationCounts,
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '@docubot/shared';

import { apiError, apiUrl } from './auth-handlers';
import { makeConversation, makeConversationMessage } from './chat-handlers';

export function makeSummary(overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: 'c1',
    number: 1042,
    displayNumber: '#1042',
    firstQuestion: 'Do you offer teeth whitening?',
    language: 'en',
    status: 'ANSWERED',
    hasNegativeFeedback: false,
    source: 'WIDGET',
    leadEmail: null,
    lastMessageAt: new Date(Date.now() - 2 * 60_000).toISOString(),
    ...overrides,
  };
}

/** A conversation detail for a summary, with a visitor question and the bot's answer. */
export function detailOf(
  summary: ConversationSummary,
  overrides: Partial<ConversationDetail> = {},
): ConversationDetail {
  return {
    ...makeConversation([
      makeConversationMessage({
        id: `${summary.id}-q`,
        conversationId: summary.id,
        role: 'USER',
        content: summary.firstQuestion,
        language: summary.language,
      }),
      makeConversationMessage({
        id: `${summary.id}-a`,
        conversationId: summary.id,
        content: 'Yes, from 800 EGP.',
        language: summary.language,
      }),
    ]),
    ...summary,
    ...overrides,
  };
}

export interface FakeConversationsApi {
  handlers: ReturnType<typeof http.get>[];
  /** Query strings of the `GET /conversations` calls, in order. */
  listCalls: string[];
  detailCalls: string[];
}

const PAGE = 2;

/**
 * In-memory `GET /conversations`, `/counts` and `/:id`: filters and paginates (page size from
 * `?limit`, default 2) with the same opaque-cursor contract as the API.
 */
export function fakeConversationsApi(
  all: ConversationSummary[],
  details: Record<string, ConversationDetail> = {},
): FakeConversationsApi {
  const detailsById = new Map(Object.entries(details));
  const api: FakeConversationsApi = { handlers: [], listCalls: [], detailCalls: [] };
  const matches = (filter: ConversationFilter) =>
    all.filter(
      (item) =>
        filter === 'all' ||
        (filter === 'unanswered' && item.status === 'UNANSWERED') ||
        (filter === 'negative' && item.hasNegativeFeedback),
    );
  api.handlers = [
    http.get(apiUrl('/conversations/counts'), () => {
      const counts: ConversationCounts = {
        all: all.length,
        unanswered: matches('unanswered').length,
        negative: matches('negative').length,
      };
      return HttpResponse.json(counts);
    }),
    http.get(apiUrl('/conversations'), ({ request }) => {
      const url = new URL(request.url);
      api.listCalls.push(url.search);
      const rows = matches((url.searchParams.get('filter') ?? 'all') as ConversationFilter);
      const start = Number(url.searchParams.get('cursor') ?? 0);
      const items = rows.slice(start, start + PAGE);
      const next = start + PAGE;
      return HttpResponse.json({ items, nextCursor: next < rows.length ? String(next) : null });
    }),
    http.get(apiUrl('/conversations/:id'), ({ params }) => {
      const id = String(params.id);
      api.detailCalls.push(id);
      const summary = all.find((item) => item.id === id);
      if (!summary) return apiError(404, 'NOT_FOUND');
      return HttpResponse.json(detailsById.get(id) ?? detailOf(summary));
    }),
  ];
  return api;
}

export const conversationsHandlers = {
  listError: () => http.get(apiUrl('/conversations'), () => apiError(500, 'INTERNAL_ERROR')),
  detailError: () => http.get(apiUrl('/conversations/:id'), () => apiError(500, 'INTERNAL_ERROR')),
};
