'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchConversation, sendFeedback, streamPlaygroundAnswer } from '@/lib/api/chat';
import { ApiRequestError } from '@/lib/api/client';
import { useApiClient } from '@/lib/api/use-api-client';
import {
  type ChatDebugEvent,
  type ChatLanguage,
  type ChatSource,
  type ConversationMessage,
  detectLanguage,
  type Feedback,
} from '@docubot/shared';

/** Why an answer failed, as shown in its error bubble. */
export type ChatFailure = 'RATE_LIMITED' | 'AI_UNAVAILABLE' | 'INVALID_INPUT' | 'NETWORK';

export interface ChatMessage {
  /** Stable React key (the server id once known). */
  key: string;
  role: 'user' | 'assistant';
  text: string;
  /** Language of this message's own text; decides its `dir`, whatever the UI locale is. */
  language: ChatLanguage;
  /** `streaming` until `done`; `error` shows the error bubble with Retry. */
  status: 'streaming' | 'done' | 'error';
  sources: ChatSource[];
  /** Server id of an assistant answer, needed to rate it. */
  messageId?: string;
  feedback: Feedback;
  failure?: ChatFailure;
  /** For an assistant message: the question it answers (sent again by Retry). */
  question?: string;
}

/** Remembers the open Playground conversation across reloads of this tab. */
export const CONVERSATION_STORAGE_KEY = 'docubot.playground.conversationId';

let sequence = 0;
const nextKey = (prefix: string) => `${prefix}-${++sequence}`;

function failureOf(error: unknown): ChatFailure {
  if (error instanceof ApiRequestError) {
    if (error.status === 429 || error.code === 'RATE_LIMITED') return 'RATE_LIMITED';
    if (error.status === 400) return 'INVALID_INPUT';
    if (error.status >= 500) return 'AI_UNAVAILABLE';
  }
  return 'NETWORK';
}

function fromServer(message: ConversationMessage): ChatMessage {
  return {
    key: message.id,
    role: message.role === 'USER' ? 'user' : 'assistant',
    text: message.content,
    language: message.language ?? detectLanguage(message.content),
    status: 'done',
    sources: message.sources,
    ...(message.role === 'ASSISTANT' ? { messageId: message.id } : {}),
    feedback: message.feedback,
  };
}

function readStoredId(): string | null {
  try {
    return window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY);
  } catch {
    return null; // storage disabled: the chat simply doesn't survive a reload
  }
}

function storeId(id: string | null) {
  try {
    if (id === null) window.sessionStorage.removeItem(CONVERSATION_STORAGE_KEY);
    else window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, id);
  } catch {
    // Storage disabled: nothing to remember.
  }
}

/**
 * State of the Playground chat: sends a question, streams the answer into the last message token
 * by token, keeps the retrieval details of the last question, rates answers, and restores the
 * tab's open conversation after a reload. An in-flight stream is aborted on clear and unmount,
 * which also stops the model call server-side.
 */
export function usePlaygroundChat() {
  const api = useApiClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [retrieval, setRetrieval] = useState<ChatDebugEvent | null>(null);
  const [restoring, setRestoring] = useState(true);
  const conversationId = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const streaming = messages.some((message) => message.status === 'streaming');

  const update = useCallback(
    (key: string, patch: (message: ChatMessage) => Partial<ChatMessage>) => {
      setMessages((current) =>
        current.map((message) =>
          message.key === key ? { ...message, ...patch(message) } : message,
        ),
      );
    },
    [],
  );

  useEffect(() => {
    const stored = readStoredId();
    if (stored === null) {
      setRestoring(false);
      return;
    }
    let cancelled = false;
    fetchConversation(api, stored)
      .then((conversation) => {
        if (cancelled) return;
        conversationId.current = conversation.id;
        setMessages(conversation.messages.map(fromServer));
      })
      .catch(() => {
        // Gone or not ours (404), or offline: start a fresh conversation instead.
        if (!cancelled) storeId(null);
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => () => controller.current?.abort(), []);

  const send = useCallback(
    async (question: string) => {
      const text = question.trim();
      if (text === '' || controller.current) return;
      const abort = new AbortController();
      controller.current = abort;
      const answerKey = nextKey('answer');
      setMessages((current) => [
        ...current,
        {
          key: nextKey('question'),
          role: 'user',
          text,
          language: detectLanguage(text),
          status: 'done',
          sources: [],
          feedback: 'NONE',
        },
        {
          key: answerKey,
          role: 'assistant',
          text: '',
          language: detectLanguage(text),
          status: 'streaming',
          sources: [],
          feedback: 'NONE',
          question: text,
        },
      ]);

      try {
        const input = conversationId.current
          ? { message: text, conversationId: conversationId.current }
          : { message: text };
        for await (const event of streamPlaygroundAnswer(api, input, abort.signal)) {
          switch (event.event) {
            case 'meta':
              conversationId.current = event.data.conversationId;
              storeId(event.data.conversationId);
              update(answerKey, () => ({ language: event.data.language }));
              break;
            case 'debug':
              setRetrieval(event.data);
              break;
            case 'token':
              update(answerKey, (message) => ({ text: message.text + event.data.text }));
              break;
            case 'sources':
              update(answerKey, () => ({ sources: event.data }));
              break;
            case 'done':
              update(answerKey, () => ({ status: 'done', messageId: event.data.messageId }));
              break;
            case 'error':
              update(answerKey, () => ({ status: 'error', failure: event.data.code }));
              break;
          }
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          update(answerKey, () => ({ status: 'error', failure: failureOf(error) }));
        }
      } finally {
        if (controller.current === abort) controller.current = null;
      }
    },
    [api, update],
  );

  /** Drops a failed answer and its question, then asks the question again. */
  const retry = useCallback(
    (answerKey: string) => {
      const index = messages.findIndex((message) => message.key === answerKey);
      const failed = index === -1 ? undefined : messages.at(index);
      if (failed?.question === undefined) return;
      const asked = index > 0 ? messages.at(index - 1)?.key : undefined;
      setMessages((current) =>
        current.filter((message) => message.key !== answerKey && message.key !== asked),
      );
      void send(failed.question);
    },
    [messages, send],
  );

  /** Rates an answer optimistically; reverts when the API refuses. */
  const rate = useCallback(
    (answerKey: string, feedback: Feedback) => {
      const answer = messages.find((message) => message.key === answerKey);
      if (answer?.messageId === undefined) return;
      const previous = answer.feedback;
      const next = previous === feedback ? 'NONE' : feedback;
      update(answerKey, () => ({ feedback: next }));
      sendFeedback(api, answer.messageId, next).catch(() => {
        update(answerKey, () => ({ feedback: previous }));
      });
    },
    [api, messages, update],
  );

  /** Stops any answer in flight and starts a new conversation with the next question. */
  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    conversationId.current = null;
    storeId(null);
    setMessages([]);
    setRetrieval(null);
  }, []);

  return { messages, retrieval, streaming, restoring, send, retry, rate, clear };
}

export type PlaygroundChat = ReturnType<typeof usePlaygroundChat>;
