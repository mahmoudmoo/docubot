import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { healthyResponse, TEST_API_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

import { fetchHealth } from './health';

describe('fetchHealth', () => {
  it('returns the parsed health payload', async () => {
    await expect(fetchHealth(TEST_API_URL)).resolves.toEqual(healthyResponse);
  });

  it('rejects when the API answers with an error status', async () => {
    server.use(http.get(`${TEST_API_URL}/health`, () => new HttpResponse(null, { status: 503 })));

    await expect(fetchHealth(TEST_API_URL)).rejects.toThrow('HTTP 503');
  });

  it('rejects a payload that breaks the shared contract', async () => {
    server.use(
      http.get(`${TEST_API_URL}/health`, () => HttpResponse.json({ status: 'down', uptime: -1 })),
    );

    await expect(fetchHealth(TEST_API_URL)).rejects.toThrow('unexpected payload');
  });
});
