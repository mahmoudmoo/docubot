import {
  type ChatEvent,
  type ConversationDetail,
  ConversationDetailSchema,
  type Feedback,
} from '@docubot/shared';

import { readChatEvents } from '../sse';

import type { ApiClient } from './client';

/**
 * Asks the Playground bot one question and yields the answer's Server-Sent Events as they
 * arrive. Pass `conversationId` to continue a conversation; omit it to start a new one.
 *
 * @throws ApiRequestError when the API refuses before streaming (400, 404, 429…).
 * @throws SseInterruptedError when the stream breaks mid-answer.
 */
export async function* streamPlaygroundAnswer(
  api: ApiClient,
  input: { message: string; conversationId?: string },
  signal?: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const response = await api.stream('/chat/playground', {
    method: 'POST',
    body: JSON.stringify(input),
    ...(signal ? { signal } : {}),
  });
  if (!response.body) throw new TypeError('The answer stream has no body');
  yield* readChatEvents(response.body);
}

/** Rates an assistant answer (`NONE` removes the rating). Idempotent. */
export async function sendFeedback(
  api: ApiClient,
  messageId: string,
  feedback: Feedback,
): Promise<void> {
  await api.request(`/messages/${encodeURIComponent(messageId)}/feedback`, {
    method: 'PATCH',
    body: JSON.stringify({ feedback }),
  });
}

/** A conversation of the caller's workspace with every message, oldest first. */
export async function fetchConversation(api: ApiClient, id: string): Promise<ConversationDetail> {
  const body = await api.request(`/conversations/${encodeURIComponent(id)}`);
  return ConversationDetailSchema.parse(body);
}
