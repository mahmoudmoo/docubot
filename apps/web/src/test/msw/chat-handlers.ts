import { http, HttpResponse } from 'msw';

import type { ChatEvent, ConversationDetail, ConversationMessage } from '@docubot/shared';

import { apiUrl } from './auth-handlers';

/** Serialises events exactly like the API's `serializeSseEvent`. */
export const sse = (...events: ChatEvent[]) =>
  events.map((event) => `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`).join('');

const encoder = new TextEncoder();

/** A response body the test feeds piece by piece, to observe rendering mid-stream. */
export function controllableStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    body,
    push(text: string) {
      controller.enqueue(encoder.encode(text));
    },
    close() {
      controller.close();
    },
    fail() {
      controller.error(new TypeError('network error'));
    },
  };
}

export const sseResponse = (body: string | ReadableStream<Uint8Array>) =>
  new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });

/** A complete answer with sources, as the fake AI would stream it. */
export function answerEvents(options: {
  conversationId?: string;
  messageId?: string;
  language?: 'en' | 'ar';
  text?: string;
  score?: number;
}): ChatEvent[] {
  const {
    conversationId = 'cconv0000000000000000001',
    messageId = 'm-answer-1',
    language = 'en',
    text = 'A check-up costs 300 EGP.',
    score = 0.86,
  } = options;
  return [
    { event: 'meta', data: { conversationId, language } },
    {
      event: 'debug',
      data: {
        threshold: 0.7,
        chunks: [
          {
            chunkId: 'k1',
            documentId: 'd1',
            documentName: 'prices-2026.pdf',
            score,
            preview: 'How much is a check-up? 300 EGP.',
          },
        ],
      },
    },
    ...text.split(' ').map((word, i, all): ChatEvent => ({
      event: 'token',
      data: { text: i < all.length - 1 ? `${word} ` : word },
    })),
    {
      event: 'sources',
      data: [{ documentId: 'd1', documentName: 'prices-2026.pdf', score }],
    },
    { event: 'done', data: { messageId, fallback: false, askEmail: false } },
  ];
}

export function makeConversationMessage(
  overrides: Partial<ConversationMessage> = {},
): ConversationMessage {
  return {
    id: 'm1',
    conversationId: 'cconv0000000000000000001',
    role: 'ASSISTANT',
    content: 'A check-up costs 300 EGP.',
    language: 'en',
    fallback: false,
    sources: [],
    feedback: 'NONE',
    createdAt: '2026-12-06T10:00:00.000Z',
    ...overrides,
  };
}

export function makeConversation(messages: ConversationMessage[]): ConversationDetail {
  return {
    id: 'cconv0000000000000000001',
    number: 1,
    displayNumber: '#1',
    firstQuestion: 'How much is a check-up?',
    language: 'en',
    status: 'ANSWERED',
    hasNegativeFeedback: false,
    source: 'PLAYGROUND',
    leadEmail: null,
    lastMessageAt: '2026-12-06T10:00:00.000Z',
    messages,
  };
}

export const chatHandlers = {
  /** `POST /chat/playground` answering with the given stream; records request bodies. */
  playground: (body: () => string | ReadableStream<Uint8Array>, requests: unknown[] = []) =>
    http.post(apiUrl('/chat/playground'), async ({ request }) => {
      requests.push(await request.json());
      return sseResponse(body());
    }),
  /** `PATCH /messages/:id/feedback`; records `[id, feedback]`. */
  feedback: (calls: [string, unknown][] = [], status = 200) =>
    http.patch(apiUrl('/messages/:id/feedback'), async ({ params, request }) => {
      const body = (await request.json()) as { feedback: unknown };
      calls.push([String(params.id), body.feedback]);
      return status === 200
        ? HttpResponse.json({ id: params.id, feedback: body.feedback })
        : HttpResponse.json(
            { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } },
            { status },
          );
    }),
  conversation: (detail: ConversationDetail | null) =>
    http.get(apiUrl('/conversations/:id'), () =>
      detail
        ? HttpResponse.json(detail)
        : HttpResponse.json(
            { error: { code: 'NOT_FOUND', message: 'Not found', requestId: 'r' } },
            { status: 404 },
          ),
    ),
};
