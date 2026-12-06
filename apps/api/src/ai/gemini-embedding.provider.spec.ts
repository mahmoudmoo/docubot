import { Logger } from '@nestjs/common';

import { EMBEDDING_DIMENSIONS, EmbeddingError } from './embedding-provider';
import {
  GEMINI_API_BASE_URL,
  GEMINI_MAX_ATTEMPTS,
  GEMINI_TIMEOUT_MS,
  GeminiEmbeddingProvider,
} from './gemini-embedding.provider';

// Placeholder: HTTP is mocked, nothing leaves the process.
const API_KEY = 'test-gemini-key-never-real-123';
const MODEL = 'gemini-embedding-001';

const vector = (seed: number): number[] =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) =>
    i === seed % EMBEDDING_DIMENSIONS ? 3 : 0,
  );

function ok(count: number, seedFrom = 0): Response {
  return Response.json({
    embeddings: Array.from({ length: count }, (_, i) => ({ values: vector(seedFrom + i) })),
  });
}

const status = (code: number, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify({ error: { message: 'quota' } }), { status: code, headers });

interface RequestBody {
  requests: {
    model: string;
    content: { parts: { text: string }[] };
    taskType: string;
    outputDimensionality: number;
  }[];
}

function setup(...responses: (Response | Error | DOMException)[]) {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
  for (const response of responses) {
    if (response instanceof Response) {
      fetchMock.mockResolvedValueOnce(response);
    } else {
      fetchMock.mockRejectedValueOnce(response);
    }
  }
  const sleep = jest.fn<Promise<void>, [number, AbortSignal | undefined]>(() => Promise.resolve());
  const provider = new GeminiEmbeddingProvider({
    apiKey: API_KEY,
    model: MODEL,
    fetch: fetchMock as unknown as typeof fetch,
    sleep,
    random: () => 0.5,
  });
  const bodyOf = (call: number): RequestBody =>
    JSON.parse(fetchMock.mock.calls.at(call)?.[1].body as string) as RequestBody;
  return { provider, fetchMock, sleep, bodyOf };
}

describe('GeminiEmbeddingProvider', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('sends a batchEmbedContents request for 768-dim document embeddings', async () => {
    const { provider, fetchMock, bodyOf } = setup(ok(2));

    const vectors = await provider.embed(['Opening hours', 'مواعيد العيادة']);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${GEMINI_API_BASE_URL}/models/${MODEL}:batchEmbedContents`);
    expect(url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'content-type': 'application/json',
      'x-goog-api-key': API_KEY,
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(bodyOf(0).requests).toEqual([
      {
        model: `models/${MODEL}`,
        content: { parts: [{ text: 'Opening hours' }] },
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: 768,
      },
      expect.objectContaining({ content: { parts: [{ text: 'مواعيد العيادة' }] } }),
    ]);
    expect(provider.name).toBe('gemini');
    // L2-normalised: the raw value 3 becomes 1.
    expect(vectors).toHaveLength(2);
    expect(vectors[0]?.[0]).toBe(1);
    expect(vectors[1]?.[1]).toBe(1);
  });

  it('uses RETRIEVAL_QUERY for questions', async () => {
    const { provider, bodyOf } = setup(ok(1));

    await provider.embed(['How much is a filling?'], { task: 'query' });

    expect(bodyOf(0).requests[0]?.taskType).toBe('RETRIEVAL_QUERY');
  });

  it('sends at most 100 texts per request and keeps the order', async () => {
    const { provider, fetchMock, bodyOf } = setup(ok(100, 0), ok(100, 100), ok(50, 200));
    const texts = Array.from({ length: 250 }, (_, i) => `text ${i}`);

    const vectors = await provider.embed(texts);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect([0, 1, 2].map((call) => bodyOf(call).requests.length)).toEqual([100, 100, 50]);
    expect(bodyOf(1).requests[0]?.content.parts[0]?.text).toBe('text 100');
    expect(vectors).toHaveLength(250);
    expect(vectors[249]?.[249]).toBe(1);
  });

  it('makes no request for no texts', async () => {
    const { provider, fetchMock } = setup();

    await expect(provider.embed([])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries 429 and 5xx with exponential backoff plus jitter, then succeeds', async () => {
    const { provider, fetchMock, sleep } = setup(status(429), status(503), ok(1));

    await expect(provider.embed(['hi'])).resolves.toHaveLength(1);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    // 1 s · 2^(attempt-1) + random(0.5) · 1 s
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1500, 2500]);
  });

  it('honours Retry-After on a 429', async () => {
    const { provider, sleep } = setup(status(429, { 'retry-after': '7' }), ok(1));

    await provider.embed(['hi']);

    expect(sleep.mock.calls[0]?.[0]).toBe(7000);
  });

  it('gives up after 4 attempts with a retryable EmbeddingError', async () => {
    const { provider, fetchMock, sleep } = setup(
      status(429),
      status(429),
      status(500),
      status(429),
    );

    const failure = provider.embed(['hi']);

    await expect(failure).rejects.toBeInstanceOf(EmbeddingError);
    await expect(failure).rejects.toMatchObject({ retryable: true });
    await expect(failure).rejects.toThrow(`after ${GEMINI_MAX_ATTEMPTS} attempts`);
    expect(fetchMock).toHaveBeenCalledTimes(GEMINI_MAX_ATTEMPTS);
    expect(sleep).toHaveBeenCalledTimes(GEMINI_MAX_ATTEMPTS - 1);
  });

  it('does not retry a rejected request (4xx other than 429)', async () => {
    const { provider, fetchMock } = setup(status(400));

    await expect(provider.embed(['hi'])).rejects.toMatchObject({
      name: 'EmbeddingError',
      retryable: false,
      message: 'Gemini embedding request failed with HTTP 400',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('times out each call after 20 s and retries timeouts and network errors', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const { provider, fetchMock } = setup(timeout, new TypeError('fetch failed'), ok(1));
    const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');

    await expect(provider.embed(['hi'])).resolves.toHaveLength(1);

    expect(timeoutSpy).toHaveBeenCalledWith(GEMINI_TIMEOUT_MS);
    expect(GEMINI_TIMEOUT_MS).toBe(20_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      'Gemini request timed out; retrying',
      'Gemini request failed (network); retrying',
    ]);
    timeoutSpy.mockRestore();
  });

  it('stops at once when the caller aborts', async () => {
    const controller = new AbortController();
    const { provider, fetchMock } = setup();
    fetchMock.mockImplementationOnce(() => {
      controller.abort(new Error('job timed out'));
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });

    await expect(provider.embed(['hi'], { signal: controller.signal })).rejects.toThrow(
      'job timed out',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects responses with the wrong count or dimensions as not retryable', async () => {
    const wrongCount = setup(ok(1));
    await expect(wrongCount.provider.embed(['a', 'b'])).rejects.toMatchObject({ retryable: false });

    const wrongSize = setup(Response.json({ embeddings: [{ values: [1, 2, 3] }] }));
    await expect(wrongSize.provider.embed(['a'])).rejects.toThrow('unexpected embedding response');

    const notJson = setup(new Response('<html>', { status: 200 }));
    await expect(notJson.provider.embed(['a'])).rejects.toBeInstanceOf(EmbeddingError);
  });

  it('never puts the API key in a URL, an error or a log line', async () => {
    const { provider, fetchMock } = setup(status(503), status(503), status(503), status(503));
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const failure = await provider.embed(['hi']).catch((caught: unknown) => caught);

    const urls = fetchMock.mock.calls.map(([url]) => url);
    const logged = JSON.stringify([warn.mock.calls, error.mock.calls] as unknown[]);
    const thrown = JSON.stringify(failure, Object.getOwnPropertyNames(failure));
    for (const text of [...urls, logged, thrown, String(failure)]) {
      expect(text).not.toContain(API_KEY);
    }
    expect(warn).toHaveBeenCalled();
    error.mockRestore();
  });
});
