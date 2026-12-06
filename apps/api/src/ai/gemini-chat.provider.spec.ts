import { Logger } from '@nestjs/common';

import {
  GEMINI_CHAT_MAX_OUTPUT_TOKENS,
  GEMINI_CHAT_TEMPERATURE,
  GeminiChatProvider,
  readSseData,
  toGeminiContents,
} from './gemini-chat.provider';
import { GEMINI_API_BASE_URL } from './gemini-embedding.provider';
import { LlmError, type LlmRequest, type LlmStreamEvent } from './llm-provider';

// Placeholder: HTTP is mocked, nothing leaves the process.
const API_KEY = 'test-gemini-key-never-real-456';
const MODEL = 'gemini-3.5-flash-lite';

const REQUEST: LlmRequest = {
  system: 'Answer only from the context.',
  messages: [
    { role: 'user', content: 'Earlier question' },
    { role: 'assistant', content: 'Earlier answer' },
    { role: 'user', content: '<context>…</context>\n<question>\nPrice?\n</question>' },
  ],
};

const encoder = new TextEncoder();

/** A body that delivers `text` in pieces of `size` bytes (splitting multi-byte characters). */
function streamOf(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = encoder.encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
}

const sse = (...payloads: unknown[]): string =>
  payloads.map((payload) => `data: ${JSON.stringify(payload)}\r\n\r\n`).join('');

const textChunk = (text: string, extra: Record<string, unknown> = {}) => ({
  candidates: [{ content: { role: 'model', parts: [{ text }] } }],
  ...extra,
});

const ok = (body: string): Response =>
  new Response(streamOf(body), { status: 200, headers: { 'content-type': 'text/event-stream' } });

const status = (code: number, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify({ error: { message: 'nope' } }), { status: code, headers });

function setup(responses: (Response | Error)[], timeoutMs?: number) {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
  for (const response of responses) {
    if (response instanceof Response) {
      fetchMock.mockResolvedValueOnce(response);
    } else {
      fetchMock.mockRejectedValueOnce(response);
    }
  }
  const sleep = jest.fn<Promise<void>, [number, AbortSignal | undefined]>(() => Promise.resolve());
  const provider = new GeminiChatProvider({
    apiKey: API_KEY,
    model: MODEL,
    fetch: fetchMock,
    sleep,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  return { provider, fetchMock, sleep };
}

async function collect(stream: AsyncIterable<LlmStreamEvent>) {
  const events: LlmStreamEvent[] = [];
  for await (const event of stream) events.push(event);
  const text = events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');
  return { events, text };
}

describe('GeminiChatProvider', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('streams the answer text, skips thoughts and reports usage last', async () => {
    const body = sse(
      textChunk('الكشف '),
      { candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }] } }] },
      textChunk('بـ 300 جنيه.', {
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 9 },
      }),
    );
    const { provider } = setup([ok(body)]);

    const { events, text } = await collect(provider.stream(REQUEST));

    expect(text).toBe('الكشف بـ 300 جنيه.');
    expect(events.at(-1)).toEqual({
      type: 'usage',
      usage: { inputTokens: 120, outputTokens: 9 },
    });
  });

  it('sends the prompt with the configured model and limits, the key only in a header', async () => {
    const { provider, fetchMock } = setup([ok(sse(textChunk('Hi')))]);

    await collect(provider.stream(REQUEST));

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${GEMINI_API_BASE_URL}/models/${MODEL}:streamGenerateContent?alt=sse`);
    expect(url).not.toContain(API_KEY);
    expect(init?.headers).toEqual({
      'content-type': 'application/json',
      'x-goog-api-key': API_KEY,
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      systemInstruction: { parts: [{ text: REQUEST.system }] },
      contents: [
        { role: 'user', parts: [{ text: 'Earlier question' }] },
        { role: 'model', parts: [{ text: 'Earlier answer' }] },
        { role: 'user', parts: [{ text: REQUEST.messages[2]?.content }] },
      ],
      generationConfig: {
        temperature: GEMINI_CHAT_TEMPERATURE,
        maxOutputTokens: GEMINI_CHAT_MAX_OUTPUT_TOKENS,
      },
    });
  });

  it('emits no usage event when the response has no usage metadata', async () => {
    const { provider } = setup([ok(sse(textChunk('Hi')))]);

    const { events } = await collect(provider.stream(REQUEST));

    expect(events).toEqual([{ type: 'text', text: 'Hi' }]);
  });

  it('retries once on a 5xx before the first token, without logging the key', async () => {
    const { provider, fetchMock, sleep } = setup([status(503), ok(sse(textChunk('Hi')))]);

    expect((await collect(provider.stream(REQUEST))).text).toBe('Hi');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(API_KEY);
  });

  it('retries once after a network error', async () => {
    const { provider, fetchMock } = setup([
      new TypeError('fetch failed'),
      ok(sse(textChunk('Hi'))),
    ]);

    expect((await collect(provider.stream(REQUEST))).text).toBe('Hi');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up as unavailable after the retry fails too', async () => {
    const { provider, fetchMock } = setup([status(500), status(502)]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({
      name: 'LlmError',
      kind: 'unavailable',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up as unavailable when the retried request fails on the network again', async () => {
    const { provider } = setup([new TypeError('fetch failed'), new TypeError('fetch failed')]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('does not retry a rejected request (4xx)', async () => {
    const { provider, fetchMock } = setup([status(400)]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({ kind: 'unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a 429 with a short Retry-After, honouring it', async () => {
    const { provider, sleep } = setup([
      status(429, { 'retry-after': '1' }),
      ok(sse(textChunk('Hi'))),
    ]);

    expect((await collect(provider.stream(REQUEST))).text).toBe('Hi');
    expect(sleep.mock.calls[0]?.[0]).toBe(1000);
  });

  it('reports rate limiting without retrying when Retry-After is long', async () => {
    const { provider, fetchMock } = setup([status(429, { 'retry-after': '30' })]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({
      kind: 'rate_limited',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports rate limiting when the retry is rate limited too', async () => {
    const { provider } = setup([status(429), status(429)]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({
      kind: 'rate_limited',
    });
  });

  it('fails as unavailable on an error payload inside the stream and cancels the body', async () => {
    const response = ok(sse(textChunk('Hi'), { error: { code: 500 } }));
    const cancel = jest.spyOn(response.body as ReadableStream, 'cancel');
    const { provider } = setup([response]);

    const events: LlmStreamEvent[] = [];
    await expect(
      (async () => {
        for await (const event of provider.stream(REQUEST)) events.push(event);
      })(),
    ).rejects.toBeInstanceOf(LlmError);
    expect(events).toEqual([{ type: 'text', text: 'Hi' }]);
    expect(cancel).toHaveBeenCalled();
  });

  it('fails as unavailable on malformed JSON', async () => {
    const { provider } = setup([ok('data: {not json\n\n')]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('fails as unavailable when the response has no body', async () => {
    const { provider } = setup([new Response(null, { status: 200 })]);

    await expect(collect(provider.stream(REQUEST))).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('times out a stream that stalls', async () => {
    let body: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stalled = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          body = controller;
          controller.enqueue(encoder.encode(sse(textChunk('Hi'))));
        },
      }),
      { status: 200 },
    );
    const fetchMock = jest.fn((_url: string, init: { signal: AbortSignal }) => {
      // Like real fetch: aborting the request signal errors the body stream.
      init.signal.addEventListener('abort', () => {
        body?.error(init.signal.reason);
      });
      return Promise.resolve(stalled);
    });
    const provider = new GeminiChatProvider({
      apiKey: API_KEY,
      model: MODEL,
      fetch: fetchMock,
      timeoutMs: 20,
    });

    await expect(collect(provider.stream(REQUEST))).rejects.toThrow('Gemini answer timed out');
  });

  it('rethrows the caller abort reason instead of an LlmError', async () => {
    const controller = new AbortController();
    const fetchMock = jest.fn((_url: string, init: { signal: AbortSignal }) => {
      controller.abort(new Error('client disconnected'));
      return Promise.reject(init.signal.reason as Error);
    });
    const provider = new GeminiChatProvider({
      apiKey: API_KEY,
      model: MODEL,
      fetch: fetchMock,
    });

    await expect(collect(provider.stream(REQUEST, { signal: controller.signal }))).rejects.toThrow(
      'client disconnected',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('toGeminiContents', () => {
  it('merges neighbouring turns of one role and drops leading model turns', () => {
    expect(
      toGeminiContents([
        { role: 'assistant', content: 'a0' },
        { role: 'user', content: 'u1' },
        { role: 'user', content: 'u2' },
        { role: 'assistant', content: 'a1' },
      ]),
    ).toEqual([
      { role: 'user', parts: [{ text: 'u1' }, { text: 'u2' }] },
      { role: 'model', parts: [{ text: 'a1' }] },
    ]);
  });
});

describe('readSseData', () => {
  const read = async (text: string, size?: number) => {
    const out: string[] = [];
    for await (const data of readSseData(streamOf(text, size))) out.push(data);
    return out;
  };

  it('joins multi-line data, ignores comments and other fields, handles LF and CRLF', async () => {
    expect(
      await read(': ping\n\nevent: x\ndata: a\ndata: b\n\nid: 3\r\ndata:c\r\n\r\ndata: last', 3),
    ).toEqual(['a\nb', 'c', 'last']);
  });

  it('ignores blocks without data', async () => {
    expect(await read(': only a comment\n\n')).toEqual([]);
  });
});
