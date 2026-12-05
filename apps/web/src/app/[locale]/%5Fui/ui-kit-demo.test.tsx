import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { renderWithIntl } from '@/test/render';

import { UiKitDemo } from './ui-kit-demo';

vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button>switch</button>,
}));

const renderDemo = (locale: 'en' | 'ar') =>
  renderWithIntl(
    <ToastProvider>
      <UiKitDemo />
    </ToastProvider>,
    locale,
  );

describe('UiKitDemo', () => {
  it.each([
    ['en', 'UI kit'],
    ['ar', 'مكتبة المكوّنات'],
  ] as const)('shows every component group (%s)', (locale, title) => {
    renderDemo(locale);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(8);
  });

  it('filters, toasts, opens the dialog and picks colours', async () => {
    const user = userEvent.setup();
    renderDemo('en');

    await user.click(screen.getByRole('button', { name: 'Failed', pressed: false }));
    expect(screen.getAllByRole('button', { name: 'Failed', pressed: true })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Show toast' }));
    expect(screen.getByRole('status')).toHaveTextContent('Changes saved.');

    await user.click(screen.getByRole('radio', { name: 'Emerald' }));
    expect(screen.getByRole('radio', { name: 'Emerald' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Open confirm dialog' }));
    expect(screen.getByRole('dialog', { name: 'Delete this document?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('retry on the error state raises a toast', async () => {
    renderDemo('en');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status')).toHaveTextContent('Changes saved.');
  });
});
