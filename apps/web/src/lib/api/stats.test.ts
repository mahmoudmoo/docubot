import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiUrl, WEB_ORIGIN } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';

import { createApiClient } from './client';
import { fetchStatsOverview } from './stats';

const api = createApiClient({ origin: WEB_ORIGIN });

describe('stats API client', () => {
  it('requests the range and rejects a malformed overview', async () => {
    const urls: string[] = [];
    server.use(
      http.get(apiUrl('/stats/overview'), ({ request }) => {
        urls.push(new URL(request.url).search);
        return HttpResponse.json({ conversations: 'nope' });
      }),
    );

    await expect(fetchStatsOverview(api, '30d')).rejects.toThrow();
    expect(urls).toEqual(['?range=30d']);
  });
});
