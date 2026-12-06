import { expect, test } from '../fixtures';

import type { TestInfo } from '@playwright/test';

/**
 * The chat engine's SSE stream, end to end through the web app's `/api/*` proxy (Next.js
 * rewrite) — the path the Playground (DOC-14) uses in production. The browser reads the stream
 * incrementally with `fetch` + a reader, like the dashboard will.
 */

const QUESTION = {
  en: { text: 'Do you do hair transplants?', fallback: "I couldn't find that in our documents." },
  ar: { text: 'بتعملوا زراعة شعر؟', fallback: 'مش لاقي المعلومة دي في ملفاتنا.' },
} as const;

function languageOf(testInfo: TestInfo): 'en' | 'ar' {
  return (testInfo.project.use.locale ?? '').startsWith('ar') ? 'ar' : 'en';
}

interface StreamResult {
  status: number;
  contentType: string | null;
  contentEncoding: string | null;
  reads: number;
  events: { event: string; data: unknown }[];
}

test.describe('Chat SSE through the web proxy', () => {
  test('streams meta, token, sources and done for an out-of-scope question (honest fallback)', async ({
    page,
    api,
  }, testInfo) => {
    const language = languageOf(testInfo);
    const question = language === 'ar' ? QUESTION.ar : QUESTION.en;
    // A fresh owner: chatting writes conversations, so the shared seeded workspace stays untouched.
    const signup = await api.signup({
      name: 'Chat Owner',
      email: `chat-${testInfo.project.name}-${testInfo.workerIndex}-${Date.now()}-${testInfo.retry}@e2e.example`,
      password: 'e2e-password-123',
    });
    expect(signup.ok(), `signup failed with HTTP ${signup.status()}`).toBe(true);
    await page.context().addCookies((await api.request.storageState()).cookies);
    await page.goto(`/${language}/dashboard`);

    const result = await page.evaluate(async (message): Promise<StreamResult> => {
      const response = await fetch('/api/chat/playground', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let text = '';
      let reads = 0;
      for (;;) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) break;
        reads++;
        text += decoder.decode(chunk.value, { stream: true });
      }
      const events = text
        .split('\n\n')
        .filter((block) => block.startsWith('event: '))
        .map((block) => {
          const [name = '', data = ''] = block.split('\n');
          return { event: name.slice(7), data: JSON.parse(data.slice(6)) as unknown };
        });
      return {
        status: response.status,
        contentType: response.headers.get('content-type'),
        contentEncoding: response.headers.get('content-encoding'),
        reads,
        events,
      };
    }, question.text);

    expect(result.status).toBe(200);
    expect(result.contentType).toBe('text/event-stream; charset=utf-8');
    // A compressed stream would be buffered by the proxy until the end.
    expect(result.contentEncoding).toBeNull();
    expect(result.reads).toBeGreaterThan(0);
    expect(result.events.map((event) => event.event)).toEqual([
      'meta',
      'debug',
      'token',
      'sources',
      'done',
    ]);
    expect(result.events[0]?.data).toMatchObject({ language });
    expect((result.events[2]?.data as { text: string }).text).toContain(question.fallback);
    expect(result.events[4]?.data).toMatchObject({ fallback: true, askEmail: true });
  });

  test('rejects an anonymous visitor with 401 before any stream starts', async ({ request }) => {
    const response = await request.post('/api/chat/playground', {
      data: { message: 'Hi' },
      headers: {
        Origin: new URL(test.info().project.use.baseURL ?? 'http://localhost:3000').origin,
      },
    });

    expect(response.status()).toBe(401);
    expect(response.headers()['content-type']).toContain('application/json');
  });
});
