import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { WidgetSettingsView } from '@/components/bot/widget-settings-view';
import { fakeBotApi } from '@/test/msw/bot-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { InstallSection } from './install-section';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const bot = fakeBotApi().state;

describe('InstallSection', () => {
  it('shows the snippet with this origin and the bot key, as text', () => {
    renderWithIntl(<InstallSection bot={bot} />, 'en', { toasts: true });

    const code = `<script src="${window.location.origin}/widget.js" data-bot="${bot.publicKey}" async></script>`;
    expect(screen.getByText(code)).toBeInTheDocument();
    // Rendered as text: no script element was created from the snippet.
    expect(document.querySelector('script[data-bot]')).toBeNull();
  });

  it('copies the exact snippet with the Copy code button', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InstallSection bot={bot} />, 'en', { toasts: true });

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(await navigator.clipboard.readText()).toBe(
      `<script src="${window.location.origin}/widget.js" data-bot="${bot.publicKey}" async></script>`,
    );
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('lists the paste instructions for HTML, WordPress and Shopify', () => {
    renderWithIntl(<InstallSection bot={bot} />, 'en', { toasts: true });
    expect(screen.getByText('Where do I paste this?')).toBeInTheDocument();
    for (const name of ['HTML website', 'WordPress', 'Shopify']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it('renders in Arabic with the code still left-to-right', () => {
    renderWithIntl(<InstallSection bot={bot} />, 'ar', { toasts: true });
    expect(screen.getByRole('heading', { name: 'كود التركيب' })).toBeInTheDocument();
    expect(screen.getByText(/data-bot=/).closest('[dir]')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('button', { name: 'انسخ الكود' })).toBeInTheDocument();
  });
});

describe('rotating the key from the Widget page', () => {
  async function renderPage() {
    const api = fakeBotApi();
    server.use(...api.handlers);
    renderWithIntl(<WidgetSettingsView />, 'en', { toasts: true });
    await screen.findByText(/data-bot="bot_aaaaaaaaaaaaaaaa"/);
    return api;
  }

  it('warns that the old snippet stops working, then swaps in the new key', async () => {
    const user = userEvent.setup();
    const api = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Rotate key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rotate the install key?' });
    expect(dialog).toHaveTextContent('stops working immediately');
    expect(api.rotations).toBe(0);

    await user.click(within(dialog).getByRole('button', { name: 'Rotate key' }));

    expect(await screen.findByText(/data-bot="bot_rotated00001"/)).toBeInTheDocument();
    expect(screen.queryByText(/bot_aaaaaaaaaaaaaaaa/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Key rotated/)).toBeInTheDocument();
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const user = userEvent.setup();
    const api = await renderPage();

    await user.click(screen.getByRole('button', { name: 'Rotate key' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(api.rotations).toBe(0);
    expect(screen.getByText(/data-bot="bot_aaaaaaaaaaaaaaaa"/)).toBeInTheDocument();
  });

  it('keeps the old key and tells the owner when rotating fails', async () => {
    const user = userEvent.setup();
    const api = await renderPage();
    api.failNextRotation = true;

    await user.click(screen.getByRole('button', { name: 'Rotate key' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Rotate key' }));

    expect(
      await screen.findByText('We could not rotate the key. Please try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/data-bot="bot_aaaaaaaaaaaaaaaa"/)).toBeInTheDocument();
  });
});
