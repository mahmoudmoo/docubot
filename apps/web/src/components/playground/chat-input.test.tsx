import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';
import { CHAT_MESSAGE_MAX_LENGTH } from '@docubot/shared';

import { ChatInput, COUNTER_THRESHOLD } from './chat-input';

describe('ChatInput', () => {
  it('sends with Enter, then clears the box (English)', async () => {
    const onSend = vi.fn();
    renderWithIntl(<ChatInput busy={false} onSend={onSend} />);

    const input = screen.getByRole('textbox', { name: 'Your question' });
    expect(input).toHaveAttribute('placeholder', 'Type your question...');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    await userEvent.type(input, 'How much is a check-up?{Enter}');

    expect(onSend).toHaveBeenCalledWith('How much is a check-up?');
    expect(input).toHaveValue('');
  });

  it('sends with the button and ignores blank questions (Arabic)', async () => {
    const onSend = vi.fn();
    renderWithIntl(<ChatInput busy={false} onSend={onSend} />, 'ar');

    const input = screen.getByRole('textbox', { name: 'سؤالك' });
    await userEvent.type(input, '   {Enter}');
    expect(onSend).not.toHaveBeenCalled();

    await userEvent.type(input, 'الكشف بكام؟');
    await userEvent.click(screen.getByRole('button', { name: 'إرسال' }));
    expect(onSend).toHaveBeenCalledWith('   الكشف بكام؟');
  });

  it('mirrors the send icon in RTL only', () => {
    const { unmount } = renderWithIntl(<ChatInput busy={false} onSend={vi.fn()} />, 'ar');
    expect(document.querySelector('svg[data-rtl]')).toHaveAttribute('data-rtl', 'true');
    unmount();
    renderWithIntl(<ChatInput busy={false} onSend={vi.fn()} />, 'en');
    expect(document.querySelector('svg[data-rtl]')).toHaveAttribute('data-rtl', 'false');
  });

  it('is disabled while an answer streams', () => {
    renderWithIntl(<ChatInput busy onSend={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('caps the question at 1 000 characters and shows a counter near the limit', () => {
    renderWithIntl(<ChatInput busy={false} onSend={vi.fn()} />);
    const input = screen.getByRole('textbox', { name: 'Your question' });
    expect(input).toHaveAttribute('maxLength', String(CHAT_MESSAGE_MAX_LENGTH));

    fireEvent.change(input, { target: { value: 'a'.repeat(COUNTER_THRESHOLD - 1) } });
    expect(screen.queryByText(/\/ 1000/)).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a'.repeat(COUNTER_THRESHOLD) } });
    expect(screen.getByText(`${COUNTER_THRESHOLD} / 1000`)).toHaveClass('text-muted-foreground');
    expect(input).toHaveAccessibleDescription(`${COUNTER_THRESHOLD} / 1000`);

    fireEvent.change(input, { target: { value: 'a'.repeat(CHAT_MESSAGE_MAX_LENGTH) } });
    expect(screen.getByText('1000 / 1000')).toHaveClass('text-danger');
  });

  it('gives focus back to the box when the answer it sent has finished', async () => {
    function Harness() {
      const [busy, setBusy] = useState(false);
      return (
        <>
          <ChatInput
            busy={busy}
            onSend={() => {
              setBusy(true);
            }}
          />
          <button
            type="button"
            onClick={() => {
              setBusy(false);
            }}
          >
            finish
          </button>
        </>
      );
    }
    renderWithIntl(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Your question' });
    await userEvent.type(input, 'Hi{Enter}');
    expect(input).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'finish' }));

    expect(input).toHaveFocus();
  });
});
