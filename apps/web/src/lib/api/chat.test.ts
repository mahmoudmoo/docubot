import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import {
  answerEvents,
  chatHandlers,
  makeConversation,
  makeConversationMessage,
  sse,
} from '@/test/msw/chat-handlers';
import { server } from '@/test/msw/server';
import type { ChatEvent } from '@docubot/shared';

import { fetchConversation, sendFeedback, streamPlaygroundAnswer } from './chat';
import { ApiRequestError, createApiClient } from './client';

describe('streamPlaygroundAnswer', () => {
  it('posts the question with cookies and yields the parsed events', async () => {
    const requests: unknown[] = [];
    let seen: Request | undefined;
    server.use(
      http.post(apiUrl('/chat/playground'), async ({ request }) => {
        seen = request.clone();
        requests.push(await request.json());
        return new HttpResponse(sse(...answerEvents({ text: 'Hi there' })), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );

    const events: ChatEvent[] = [];
    for await (const event of streamPlaygroundAnswer(createApiClient(), {
      message: 'Hi',
      conversationId: 'c1',
    })) {
      events.push(event);
    }

    expect(requests).toEqual([{ message: 'Hi', conversationId: 'c1' }]);
    expect(seen?.headers.get('accept')).toBe('text/event-stream');
    expect(seen?.headers.get('content-type')).toBe('application/json');
    expect(seen?.credentials).toBe('include');
    expect(events.map((event) => event.event)).toEqual([
      'meta',
      'debug',
      'token',
      'token',
      'sources',
      'done',
    ]);
  });

  it('throws the JSON error of a refusal before the stream starts', async () => {
    server.use(http.post(apiUrl('/chat/playground'), () => apiError(429, 'RATE_LIMITED')));

    const stream = streamPlaygroundAnswer(createApiClient(), { message: 'Hi' });
    await expect(stream.next()).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('refreshes an expired session once and retries the stream', async () => {
    let calls = 0;
    server.use(
      http.post(apiUrl('/chat/playground'), () => {
        calls += 1;
        return calls === 1
          ? apiError(401, 'UNAUTHORIZED')
          : new HttpResponse(sse(...answerEvents({})), {
              headers: { 'Content-Type': 'text/event-stream' },
            });
      }),
      http.post(apiUrl('/auth/refresh'), () => new HttpResponse(null, { status: 204 })),
    );

    const first = await streamPlaygroundAnswer(createApiClient(), { message: 'Hi' }).next();
    expect(first.value).toMatchObject({ event: 'meta' });
    expect(calls).toBe(2);
  });

  it('reports an expired session when the refresh fails', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.post(apiUrl('/chat/playground'), () => apiError(401, 'UNAUTHORIZED')),
      http.post(apiUrl('/auth/refresh'), () => apiError(401, 'UNAUTHORIZED')),
    );

    const stream = streamPlaygroundAnswer(createApiClient({ onSessionExpired }), {
      message: 'Hi',
    });
    await expect(stream.next()).rejects.toBeInstanceOf(ApiRequestError);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('rejects a response without a body', async () => {
    server.use(
      http.post(apiUrl('/chat/playground'), () => new HttpResponse(null, { status: 204 })),
    );
    await expect(
      streamPlaygroundAnswer(createApiClient(), { message: 'Hi' }).next(),
    ).rejects.toThrow('no body');
  });
});

describe('sendFeedback', () => {
  it('patches the rating of a message', async () => {
    const calls: [string, unknown][] = [];
    server.use(chatHandlers.feedback(calls));

    await sendFeedback(createApiClient(), 'm1', 'UP');

    expect(calls).toEqual([['m1', 'UP']]);
  });
});

describe('fetchConversation', () => {
  it('returns the validated conversation', async () => {
    const detail = makeConversation([makeConversationMessage()]);
    server.use(chatHandlers.conversation(detail));

    await expect(fetchConversation(createApiClient(), detail.id)).resolves.toEqual(detail);
  });
});
