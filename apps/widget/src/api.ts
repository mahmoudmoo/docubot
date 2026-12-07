import type { ChatEvent, WidgetConfig } from '@docubot/shared';

import { SseParser } from './sse';

/** A failed API call; `status` 0 means the network failed before any response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** Seconds from `Retry-After` (429), if any. */
    readonly retryAfter?: number,
  ) {
    super(`DocuBot API error ${status}`);
  }
}

export interface ChatRequest {
  visitorId: string;
  conversationId?: string;
  message: string;
}

/**
 * Client of the public widget API. Every request is `credentials: 'omit'`: the widget runs on
 * customer sites and must never carry cookies to our API (the API does not allow credentials
 * for these routes anyway).
 */
export class WidgetApi {
  private readonly base: string;

  constructor(apiBase: string, botKey: string) {
    this.base = `${apiBase}/public/bots/${encodeURIComponent(botKey)}`;
  }

  async config(): Promise<WidgetConfig> {
    const res = await this.request('/config', { method: 'GET' });
    return (await res.json()) as WidgetConfig;
  }

  /** Sends a question and yields the answer events as they stream in. */
  async *chat(body: ChatRequest, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const res = await this.request('/chat', jsonInit('POST', body, signal));
    if (!res.body) {
      throw new ApiError(0);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      yield* parser.push(decoder.decode(value, { stream: true }));
    }
    yield* parser.push(`${decoder.decode()}\n\n`);
  }

  async feedback(messageId: string, visitorId: string, feedback: string): Promise<void> {
    await this.request(
      `/messages/${encodeURIComponent(messageId)}/feedback`,
      jsonInit('PATCH', { visitorId, feedback }),
    );
  }

  /** Leaves the visitor's email on an unanswered conversation (lead hand-off). */
  async lead(conversationId: string, visitorId: string, email: string): Promise<void> {
    await this.request(
      `/conversations/${encodeURIComponent(conversationId)}/lead`,
      jsonInit('POST', { visitorId, email }),
    );
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, { ...init, credentials: 'omit', mode: 'cors' });
    } catch {
      throw new ApiError(0);
    }
    if (!res.ok) {
      const retryAfter = Number(res.headers.get('Retry-After'));
      throw new ApiError(res.status, retryAfter > 0 ? retryAfter : undefined);
    }
    return res;
  }
}

function jsonInit(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  };
}
