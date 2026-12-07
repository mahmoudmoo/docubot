import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Page from '@/app/[locale]/(app)/playground/page';
import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import {
  answerEvents,
  chatHandlers,
  controllableStream,
  makeConversation,
  makeConversationMessage,
  sse,
  sseResponse,
} from '@/test/msw/chat-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { CONVERSATION_STORAGE_KEY } from './use-playground-chat';

// A stable router, like the real one: the API client is memoised on it.
// Digit runs in RTL text are wrapped in LRI/PDI (see isolateLtrRuns).
const isolatedPrice = `سعر الكشف ${String.fromCharCode(0x2066)}300${String.fromCharCode(0x2069)} جنيه.`;
const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }));

const CONVERSATION_ID = 'cconv0000000000000000001';

async function ask(text: string) {
  await userEvent.type(
    screen.getByRole('textbox', { name: /Your question|سؤالك/ }),
    `${text}{Enter}`,
  );
}

describe('Playground page', () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('streams an answer token by token, with its source and the retrieval details', async () => {
    const stream = controllableStream();
    const requests: unknown[] = [];
    server.use(chatHandlers.playground(() => stream.body, requests));
    renderWithIntl(<Page />);

    expect(screen.getByRole('heading', { level: 1, name: 'Playground' })).toBeInTheDocument();
    expect(screen.getByText('Do you accept AXA?').tagName).toBe('BDI');
    expect(screen.getByText(/Ask a question to see which chunks/)).toBeInTheDocument();

    await ask('How much is a check-up?');
    expect(await screen.findByRole('status', { name: 'The bot is typing' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeDisabled();

    const events = answerEvents({ text: 'A check-up costs 300 EGP.' });
    // meta, debug and the first token only.
    stream.push(sse(...events.slice(0, 3)));
    // The first token shows up before the rest of the answer exists.
    expect(await screen.findByText('A')).toBeInTheDocument();
    expect(screen.getAllByTestId('retrieval-chunk')).toHaveLength(1);

    stream.push(sse(...events.slice(3)));
    stream.close();
    expect(await screen.findByText('A check-up costs 300 EGP.')).toBeInTheDocument();
    expect(screen.getByTestId('message-source')).toHaveTextContent('Source: prices-2026.pdf');
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Your question' })).toBeEnabled();
    });
    expect(requests).toEqual([{ message: 'How much is a check-up?' }]);
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBe(CONVERSATION_ID);
  });

  it('continues the same conversation with the next question', async () => {
    const requests: unknown[] = [];
    server.use(chatHandlers.playground(() => sse(...answerEvents({})), requests));
    renderWithIntl(<Page />);

    await ask('First?');
    await screen.findByRole('button', { name: 'Helpful answer' });
    await ask('Second?');
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Helpful answer' })).toHaveLength(2);
    });

    expect(requests).toEqual([
      { message: 'First?' },
      { message: 'Second?', conversationId: CONVERSATION_ID },
    ]);
  });

  it('rates an answer, un-rates it on a second click, and reverts when the API fails', async () => {
    const calls: [string, unknown][] = [];
    server.use(
      chatHandlers.playground(() => sse(...answerEvents({ messageId: 'm42' }))),
      chatHandlers.feedback(calls),
    );
    renderWithIntl(<Page />);
    await ask('Hi');

    const up = await screen.findByRole('button', { name: 'Helpful answer' });
    await userEvent.click(up);
    expect(up).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(up);
    expect(up).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => {
      expect(calls).toEqual([
        ['m42', 'UP'],
        ['m42', 'NONE'],
      ]);
    });

    server.use(chatHandlers.feedback([], 500));
    const down = screen.getByRole('button', { name: 'Not helpful' });
    await userEvent.click(down);
    await waitFor(() => {
      expect(down).toHaveAttribute('aria-pressed', 'false');
    });
  });

  it('shows an error bubble on an error event, and Retry asks the question again', async () => {
    let calls = 0;
    server.use(
      chatHandlers.playground(() => {
        calls += 1;
        return calls === 1
          ? sse(
              { event: 'meta', data: { conversationId: CONVERSATION_ID, language: 'en' } },
              { event: 'error', data: { code: 'AI_UNAVAILABLE' } },
            )
          : sse(...answerEvents({ text: 'Back online.' }));
      }),
    );
    renderWithIntl(<Page />);
    await ask('Are you open?');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("The bot couldn't answer right now.");
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Back online.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByText('Are you open?')).toHaveLength(1);
  });

  it.each([
    ['a refusal before streaming (429)', () => apiError(429, 'RATE_LIMITED'), 'Too many questions'],
    ['an invalid question (400)', () => apiError(400, 'VALIDATION_ERROR'), 'empty or too long'],
    ['a server error (500)', () => apiError(500, 'INTERNAL'), "couldn't answer right now"],
    ['a network failure', () => HttpResponse.error(), 'The connection was lost'],
  ])('explains %s', async (_label, respond, message) => {
    server.use(http.post(apiUrl('/chat/playground'), respond));
    renderWithIntl(<Page />);
    await ask('Hi');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('explains a stream that breaks mid-answer (Arabic)', async () => {
    const stream = controllableStream();
    server.use(chatHandlers.playground(() => stream.body));
    renderWithIntl(<Page />, 'ar');
    await ask('الكشف بكام؟');

    stream.push(sse({ event: 'token', data: { text: 'سعر ' } }));
    await screen.findByText('سعر');
    stream.fail();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('الاتصال اتقطع قبل ما الإجابة تخلص.');
    expect(within(alert).getByText('سعر')).toHaveAttribute('dir', 'rtl');
  });

  it('Clear chat stops the answer in flight and starts a new conversation', async () => {
    const stream = controllableStream();
    const requests: unknown[] = [];
    let calls = 0;
    server.use(
      chatHandlers.playground(() => {
        calls += 1;
        return calls === 1 ? stream.body : sse(...answerEvents({}));
      }, requests),
    );
    renderWithIntl(<Page />);
    await ask('First?');
    stream.push(sse(...answerEvents({}).slice(0, 3)));
    await screen.findByText('A');

    await userEvent.click(screen.getByRole('button', { name: 'Clear chat' }));

    expect(screen.queryByText('First?')).not.toBeInTheDocument();
    expect(screen.getByText('Ask a question to see how your bot answers.')).toBeInTheDocument();
    expect(screen.getByText(/Ask a question to see which chunks/)).toBeInTheDocument();
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await ask('Fresh?');
    await screen.findByRole('button', { name: 'Helpful answer' });
    expect(requests).toEqual([{ message: 'First?' }, { message: 'Fresh?' }]);
  });

  it('hides and shows the retrieval details', async () => {
    renderWithIntl(<Page />);
    const toggle = screen.getByRole('button', { name: 'Hide retrieval details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(toggle);
    expect(screen.queryByRole('heading', { name: 'Retrieval details' })).not.toBeInTheDocument();
    expect(toggle).toHaveTextContent('Show retrieval details');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(toggle);
    expect(screen.getByRole('heading', { name: 'Retrieval details' })).toBeInTheDocument();
  });

  it('restores the open conversation after a reload, with its ratings (Arabic)', async () => {
    window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, CONVERSATION_ID);
    server.use(
      chatHandlers.conversation(
        makeConversation([
          makeConversationMessage({
            id: 'm0',
            role: 'USER',
            content: 'الكشف بكام؟',
            language: 'ar',
          }),
          makeConversationMessage({
            id: 'm1',
            content: 'سعر الكشف 300 جنيه.',
            language: 'ar',
            feedback: 'UP',
            sources: [{ documentId: 'd1', documentName: 'prices-2026.pdf', score: 0.9 }],
          }),
          makeConversationMessage({ id: 'm2', role: 'USER', content: 'hello', language: null }),
        ]),
      ),
    );
    renderWithIntl(<Page />, 'ar');

    expect(screen.getByRole('heading', { level: 1, name: 'ساحة التجربة' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'جاري تحميل المحادثة…' })).toBeInTheDocument();
    expect(await screen.findByText(isolatedPrice)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إجابة مفيدة' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('message-source')).toHaveTextContent('المصدر: prices-2026.pdf');
    expect(screen.getByText('hello').closest('[dir]')).toHaveAttribute('dir', 'ltr');
  });

  it('starts fresh when the remembered conversation is gone', async () => {
    window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, CONVERSATION_ID);
    server.use(chatHandlers.conversation(null));
    renderWithIntl(<Page />);

    expect(
      await screen.findByText('Ask a question to see how your bot answers.'),
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBeNull();
  });

  it('aborts the stream when the page unmounts', async () => {
    const stream = controllableStream();
    let aborted = false;
    server.use(
      http.post(apiUrl('/chat/playground'), ({ request }) => {
        request.signal.addEventListener('abort', () => {
          aborted = true;
        });
        return sseResponse(stream.body);
      }),
    );
    const { unmount } = renderWithIntl(<Page />);
    await ask('Hi');
    stream.push(sse(...answerEvents({}).slice(0, 3)));
    await screen.findByText('A');

    unmount();

    await waitFor(() => {
      expect(aborted).toBe(true);
    });
  });
});
