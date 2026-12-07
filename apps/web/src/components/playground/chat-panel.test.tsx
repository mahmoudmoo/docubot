import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { ChatPanel, type ChatPanelProps } from './chat-panel';

import type { ChatMessage } from './use-playground-chat';

// Digit runs in RTL text are wrapped in LRI/PDI (see isolateLtrRuns).
const isolatedPrice = `سعر الكشف ${String.fromCharCode(0x2066)}300${String.fromCharCode(0x2069)} جنيه.`;
const question = (text: string, language: 'en' | 'ar' = 'en'): ChatMessage => ({
  key: `q-${text}`,
  role: 'user',
  text,
  language,
  status: 'done',
  sources: [],
  feedback: 'NONE',
});

/** An answer; an override set to `undefined` removes that field. */
function answer(
  overrides: { [K in keyof ChatMessage]?: ChatMessage[K] | undefined } = {},
): ChatMessage {
  const message: Record<string, unknown> = {
    key: 'a-1',
    role: 'assistant',
    text: 'We accept MedNet, GlobeMed and AXA.',
    language: 'en',
    status: 'done',
    sources: [{ documentId: 'd1', documentName: 'insurance-partners.pdf', score: 0.89 }],
    messageId: 'm1',
    feedback: 'NONE',
    question: 'Do you accept AXA?',
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) Reflect.deleteProperty(message, key);
    else Reflect.set(message, key, value);
  }
  return message as unknown as ChatMessage;
}

function renderPanel(props: Partial<ChatPanelProps> = {}, locale: 'en' | 'ar' = 'en') {
  const handlers = { onSend: vi.fn(), onRetry: vi.fn(), onRate: vi.fn() };
  const view = renderWithIntl(
    <ChatPanel messages={[]} busy={false} {...handlers} {...props} />,
    locale,
  );
  return { ...handlers, ...view };
}

describe('ChatPanel', () => {
  it('shows an empty state before the first question (English and Arabic)', () => {
    const { unmount } = renderPanel();
    expect(screen.getByText('Ask a question to see how your bot answers.')).toBeInTheDocument();
    unmount();
    renderPanel({}, 'ar');
    expect(screen.getByText('اسأل سؤال وشوف البوت هيرد إزاي.')).toBeInTheDocument();
  });

  it('shows a skeleton while the previous conversation loads, with the input disabled', () => {
    renderPanel({ loading: true });
    expect(screen.getByRole('status', { name: 'Loading the conversation…' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeDisabled();
  });

  it('gives every message the direction of its own language, whatever the UI locale', () => {
    renderPanel(
      {
        messages: [
          question('الكشف بكام؟', 'ar'),
          answer({
            key: 'a-ar',
            text: 'سعر الكشف 300 جنيه.',
            language: 'ar',
            sources: [{ documentId: 'd2', documentName: 'prices-2026.pdf', score: 0.9 }],
          }),
          question('Do you accept AXA?'),
          answer(),
        ],
      },
      'en',
    );

    expect(screen.getByText('الكشف بكام؟').closest('[dir]')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText(isolatedPrice).closest('[dir]')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('Do you accept AXA?').closest('[dir]')).toHaveAttribute('dir', 'ltr');
    // The source line speaks the answer's language too.
    const [arabicSource, englishSource] = screen.getAllByTestId('message-source');
    expect(arabicSource).toHaveTextContent('المصدر: prices-2026.pdf');
    expect(englishSource).toHaveTextContent('Source: insurance-partners.pdf');
  });

  it('shows a typing indicator before the first token, then the streamed text', () => {
    const streaming = answer({ text: '', status: 'streaming', sources: [], messageId: undefined });
    const { rerender } = renderPanel({ messages: [question('Hi'), streaming], busy: true });

    expect(screen.getByRole('status', { name: 'The bot is typing' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Helpful answer' })).not.toBeInTheDocument();

    rerender(
      <ChatPanel
        messages={[question('Hi'), { ...streaming, text: 'We accept ' }]}
        busy
        onSend={vi.fn()}
        onRetry={vi.fn()}
        onRate={vi.fn()}
      />,
    );
    expect(screen.getByText('We accept')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'The bot is typing' })).not.toBeInTheDocument();
  });

  it('renders message text as plain text, never as HTML', () => {
    renderPanel({ messages: [answer({ text: '<img src=x onerror=alert(1)>' })] });
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('rates an answer with toggle buttons (Arabic labels)', async () => {
    const { onRate } = renderPanel({ messages: [answer({ feedback: 'UP' })] }, 'ar');

    const up = screen.getByRole('button', { name: 'إجابة مفيدة' });
    const down = screen.getByRole('button', { name: 'مش مفيدة' });
    expect(up).toHaveAttribute('aria-pressed', 'true');
    expect(down).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(down);
    await userEvent.click(up);
    expect(onRate.mock.calls).toEqual([
      ['a-1', 'DOWN'],
      ['a-1', 'UP'],
    ]);
  });

  it('shows an error bubble whose Retry asks again', async () => {
    const { onRetry } = renderPanel({
      messages: [question('Hi'), answer({ status: 'error', failure: 'AI_UNAVAILABLE', text: '' })],
    });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("The bot couldn't answer right now. Please try again.");
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledWith('a-1');
  });

  it('keeps partial text in the error bubble and falls back to the network message', () => {
    renderPanel(
      { messages: [answer({ status: 'error', failure: undefined, text: 'We accept' })] },
      'ar',
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('We accept');
    expect(alert).toHaveTextContent('الاتصال اتقطع قبل ما الإجابة تخلص.');
    expect(within(alert).getByRole('button', { name: 'حاول تاني' })).toBeInTheDocument();
  });

  it('sends questions typed into the box', async () => {
    const { onSend } = renderPanel();
    await userEvent.type(screen.getByRole('textbox', { name: 'Your question' }), 'Hi{Enter}');
    expect(onSend).toHaveBeenCalledWith('Hi');
  });

  describe('auto-scroll', () => {
    function geometry(element: HTMLElement, scrollHeight: number) {
      Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
      Object.defineProperty(element, 'clientHeight', { configurable: true, value: 300 });
    }

    function Harness({ messages }: { messages: ChatMessage[] }) {
      return (
        <ChatPanel
          messages={messages}
          busy={false}
          onSend={vi.fn()}
          onRetry={vi.fn()}
          onRate={vi.fn()}
        />
      );
    }

    it('follows new text while the reader is at the bottom, not after they scroll up', () => {
      const first = [question('Hi'), answer({ text: 'One' })];
      const { rerender } = renderWithIntl(<Harness messages={first} />);
      const list = screen.getByTestId('chat-scroll');

      geometry(list, 1000);
      act(() => {
        rerender(<Harness messages={[...first, question('Again')]} />);
      });
      expect(list.scrollTop).toBe(1000);

      // The reader scrolls up to read an earlier answer.
      list.scrollTop = 200;
      fireEvent.scroll(list);
      geometry(list, 1400);
      act(() => {
        rerender(<Harness messages={[...first, question('Again'), question('More')]} />);
      });
      expect(list.scrollTop).toBe(200);

      // Back at the bottom: following resumes.
      list.scrollTop = 1100;
      fireEvent.scroll(list);
      geometry(list, 1800);
      act(() => {
        rerender(<Harness messages={[...first, question('Again'), question('Last')]} />);
      });
      expect(list.scrollTop).toBe(1800);
    });
  });
});
