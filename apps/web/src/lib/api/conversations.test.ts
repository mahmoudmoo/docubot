import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiUrl, WEB_ORIGIN } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';

import { createApiClient } from './client';
import { fetchConversationCounts, fetchConversations } from './conversations';

const api = createApiClient({ origin: WEB_ORIGIN });

describe('conversations API client', () => {
  it('sends the filter, cursor and limit and parses the page', async () => {
    const urls: string[] = [];
    server.use(
      http.get(apiUrl('/conversations'), ({ request }) => {
        urls.push(new URL(request.url).search);
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    await expect(
      fetchConversations(api, { filter: 'unanswered', cursor: 'abc', limit: 5 }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    await fetchConversations(api, { filter: 'all' });

    expect(urls).toEqual(['?filter=unanswered&cursor=abc&limit=5', '?filter=all']);
  });

  it('rejects a malformed page', async () => {
    server.use(http.get(apiUrl('/conversations'), () => HttpResponse.json({ items: 'nope' })));
    await expect(fetchConversations(api, { filter: 'all' })).rejects.toThrow();
  });

  it('fetches the counts', async () => {
    server.use(
      http.get(apiUrl('/conversations/counts'), () =>
        HttpResponse.json({ all: 4, unanswered: 2, negative: 1 }),
      ),
    );
    await expect(fetchConversationCounts(api)).resolves.toEqual({
      all: 4,
      unanswered: 2,
      negative: 1,
    });
  });
});
