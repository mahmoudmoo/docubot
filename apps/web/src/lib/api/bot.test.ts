import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiUrl } from '@/test/msw/auth-handlers';
import { defaultBot } from '@/test/msw/bot-handlers';
import { server } from '@/test/msw/server';

import { fetchBot, rotateBotKey, updateBot } from './bot';
import { createApiClient } from './client';

const api = createApiClient();

describe('bot API', () => {
  it('fetches the validated bot', async () => {
    server.use(http.get(apiUrl('/bot'), () => HttpResponse.json(defaultBot)));
    await expect(fetchBot(api)).resolves.toEqual(defaultBot);
  });

  it('rejects a response that breaks the contract', async () => {
    server.use(http.get(apiUrl('/bot'), () => HttpResponse.json({ name: 1 })));
    await expect(fetchBot(api)).rejects.toThrow();
  });

  it('sends a patch with PATCH /bot', async () => {
    let seen: { method: string; body: unknown } | undefined;
    server.use(
      http.patch(apiUrl('/bot'), async ({ request }) => {
        seen = { method: request.method, body: await request.json() };
        return HttpResponse.json({ ...defaultBot, name: 'New' });
      }),
    );
    await expect(updateBot(api, { name: 'New' })).resolves.toMatchObject({ name: 'New' });
    expect(seen).toEqual({ method: 'PATCH', body: { name: 'New' } });
  });
});

describe('rotateBotKey', () => {
  it('posts to /bot/rotate-key and returns the new key', async () => {
    let method = '';
    server.use(
      http.post(apiUrl('/bot/rotate-key'), ({ request }) => {
        method = request.method;
        return HttpResponse.json({ publicKey: 'bot_bbbbbbbbbbbbbbbb' });
      }),
    );
    await expect(rotateBotKey(api)).resolves.toEqual({ publicKey: 'bot_bbbbbbbbbbbbbbbb' });
    expect(method).toBe('POST');
  });

  it('rejects a response that breaks the contract', async () => {
    server.use(http.post(apiUrl('/bot/rotate-key'), () => HttpResponse.json({})));
    await expect(rotateBotKey(api)).rejects.toThrow();
  });
});
