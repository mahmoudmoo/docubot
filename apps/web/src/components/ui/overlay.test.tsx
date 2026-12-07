import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { Button } from './button';
import { CodeBlock } from './code-block';
import { ConfirmDialog } from './dialog';
import { ToastProvider, useToast } from './toast';

function ToastDemo({ tone }: { tone?: 'success' | 'error' }) {
  const toast = useToast();
  return (
    <Button
      onClick={() => {
        toast.show('Saved', tone);
      }}
    >
      fire
    </Button>
  );
}

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces a message in a polite live region and auto-dismisses', async () => {
    renderWithIntl(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    );
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'fire' }));

    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Saved')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('can be dismissed manually and supports the error tone', async () => {
    renderWithIntl(
      <ToastProvider>
        <ToastDemo tone="error" />
      </ToastProvider>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'fire' }));
    expect(screen.getByText('Saved').parentElement).toHaveClass('text-danger');

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('throws a helpful error outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderWithIntl(<ToastDemo />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });
});

describe('ConfirmDialog', () => {
  function setup(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();
    renderWithIntl(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete?"
        description="Cannot undo"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
        {...overrides}
      />,
    );
    return { onOpenChange, onConfirm };
  }

  it('is a named, described modal dialog', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Delete?' });
    expect(dialog).toHaveAccessibleDescription('Cannot undo');
  });

  it('confirms and cancels', async () => {
    const { onConfirm, onOpenChange } = setup({ destructive: true });
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('bg-danger');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes with Escape', async () => {
    const { onOpenChange } = setup();
    await userEvent.setup().keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes with the localized close button', async () => {
    const { onOpenChange } = setup();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('disables confirm while loading', () => {
    setup({ loading: true });
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('renders nothing when closed', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('CodeBlock', () => {
  it('is always left-to-right and shows the code', () => {
    renderWithIntl(<CodeBlock code="<script></script>" />, 'ar');
    expect(screen.getByText('<script></script>').closest('[dir]')).toHaveAttribute('dir', 'ltr');
  });

  it('copies to the clipboard and confirms, then resets', async () => {
    const user = userEvent.setup();
    renderWithIntl(<CodeBlock code="npm i" />);
    // userEvent installs a clipboard stub on `navigator` when set up.
    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(await navigator.clipboard.readText()).toBe('npm i');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('resets the label after a moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithIntl(<CodeBlock code="x" />);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    // The label flips only after the awaited clipboard write resolves, so wait for it.
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    // findByRole resolves on the DOM update, which can come before React runs the effect that
    // schedules the reset timer; flush pending effects first so the timer exists (was flaky in CI).
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('keeps the Copied state until 1.5 s have passed, not before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithIntl(<CodeBlock code="x" />);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('announces the copy through a polite live region and honours a custom label', async () => {
    const user = userEvent.setup();
    renderWithIntl(<CodeBlock code="x" copyLabel="Copy code" />);
    await user.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(
      await screen.findByText('Copied', { selector: '[aria-live="polite"]' }),
    ).toBeInTheDocument();
  });

  it('falls back to selecting the text when the Clipboard API is unavailable', async () => {
    const user = userEvent.setup();
    renderWithIntl(<CodeBlock code="fallback code" />);
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    // jsdom has no execCommand: the copy fails and the user is told to press Ctrl+C.
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(
      await screen.findByText(/Press Ctrl\+C/, { selector: '[aria-live="polite"]' }),
    ).toBeInTheDocument();
    expect(window.getSelection()?.toString()).toBe('fallback code');
    vi.restoreAllMocks();
  });

  it('reports Copied when the fallback copy command succeeds', async () => {
    const user = userEvent.setup();
    renderWithIntl(<CodeBlock code="fallback code" />);
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    Object.defineProperty(document, 'execCommand', { value: () => true, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('has a keyboard-focusable scroll area', () => {
    renderWithIntl(<CodeBlock code="x" />);
    expect(screen.getByText('x').closest('pre')).toHaveAttribute('tabindex', '0');
  });
});
