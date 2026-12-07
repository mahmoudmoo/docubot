import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, WidgetApi } from './api';

const KEY = 'bot_AAAAAAAAAAAAAAAA';
const BASE = 'https://docubot-web.vercel.app/api';
const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WidgetApi', () => {
  const api = new WidgetApi(BASE, KEY);

  it('fetches the config without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ name: 'Smile Assistant' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.config()).resolves.toEqual({ name: 'Smile Assistant' });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/public/bots/${KEY}/config`, {
      method: 'GET',
      credentials: 'omit',
      mode: 'cors',
    });
  });

  it('streams chat events as they arrive', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          streamOf([
            'event: meta\ndata: {"conversationId":"c1","language":"en"}\n\nevent: tok',
            'en\ndata: {"text":"Hi"}\n\n',
            'event: done\ndata: {"messageId":"m1","fallback":false,"askEmail":false}',
          ]),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const events = [];
    for await (const event of api.chat({ visitorId: VISITOR, message: 'Hi' })) {
      events.push(event.event);
    }

    expect(events).toEqual(['meta', 'token', 'done']);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/public/bots/${KEY}/chat`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(JSON.parse(init.body as string)).toEqual({ visitorId: VISITOR, message: 'Hi' });
  });

  it('turns a 429 into an ApiError with Retry-After', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response('{}', { status: 429, headers: { 'Retry-After': '30' } })),
    );
    const error = await api.config().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, retryAfter: 30 });
  });

  it('turns a network failure into status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.config()).rejects.toMatchObject({ status: 0 });
  });

  it('reports a response without a body as a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    const iterator = api.chat({ visitorId: VISITOR, message: 'Hi' })[Symbol.asyncIterator]();
    await expect(iterator.next()).rejects.toMatchObject({ status: 0 });
  });

  it('sends feedback for a message', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
    await api.feedback('m1', VISITOR, 'UP');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/public/bots/${KEY}/messages/m1/feedback`);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ visitorId: VISITOR, feedback: 'UP' });
  });

  it('sends a lead email for a conversation, without cookies', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ conversationId: 'c1', saved: true }));
    vi.stubGlobal('fetch', fetchMock);
    await api.lead('c1', VISITOR, 'visitor@example.com');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/public/bots/${KEY}/conversations/c1/lead`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toEqual({
      visitorId: VISITOR,
      email: 'visitor@example.com',
    });
  });
});
