import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiUrl } from '@/test/msw/auth-handlers';
import { fakeBotApi } from '@/test/msw/bot-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { WidgetSettingsView } from './widget-settings-view';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const preview = () => screen.getByRole('region', { name: 'Live preview' });

async function renderLoaded(locale: 'en' | 'ar' = 'en') {
  const api = fakeBotApi();
  server.use(...api.handlers);
  renderWithIntl(<WidgetSettingsView />, locale, { toasts: true });
  await screen.findByLabelText(/Bot name|اسم البوت/);
  return api;
}

describe('WidgetSettingsView', () => {
  beforeEach(() => {
    push.mockReset();
  });

  it('loads the saved bot into the form and the preview, with Save disabled until edited', async () => {
    await renderLoaded();

    expect(screen.getByRole('heading', { level: 1, name: 'Widget & install' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Bot name/)).toHaveValue('Smile Assistant');
    expect(within(preview()).getByTestId('preview-header')).toHaveTextContent('Smile Assistant');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('shows a skeleton first and an error state with retry when loading fails', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/bot'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'X', message: 'x', requestId: 'r' } },
              { status: 500 },
            )
          : HttpResponse.json(fakeBotApi().state);
      }),
    );
    renderWithIntl(<WidgetSettingsView />, 'en', { toasts: true });

    expect(screen.getByRole('status', { name: 'Loading bot settings' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText(/Bot name/)).toHaveValue('Smile Assistant');
  });

  it('saves the changes, clears the dirty state and confirms with a toast', async () => {
    const api = await renderLoaded();
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText(/Bot name/));
    await user.type(screen.getByLabelText(/Bot name/), 'Helper');
    await user.click(screen.getByRole('radio', { name: 'Teal' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Bot settings saved.')).toBeInTheDocument();
    expect(api.patches).toHaveLength(1);
    expect(api.patches[0]).toMatchObject({ name: 'Helper', color: '#0F766E' });
    expect(api.state).toMatchObject({ name: 'Helper', color: '#0F766E' });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('shows validation errors and does not call the API', async () => {
    const api = await renderLoaded();
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText(/Bot name/));
    await user.type(screen.getByLabelText(/Bot name/), 'A');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByText('Enter at least 2 characters.')).toBeInTheDocument();
    expect(api.patches).toHaveLength(0);

    await user.type(screen.getByLabelText(/Bot name/), 'B');
    expect(screen.queryByText('Enter at least 2 characters.')).not.toBeInTheDocument();
  });

  it('blocks a low-contrast colour client-side', async () => {
    const api = await renderLoaded();
    const user = userEvent.setup();
    const custom = screen.getByLabelText('Custom colour');

    await user.clear(custom);
    await user.type(custom, '#FFFF00');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('hard to read');
    expect(api.patches).toHaveLength(0);
  });

  it('keeps the edits and reports an error toast when saving fails', async () => {
    const api = await renderLoaded();
    api.failNextPatch = true;
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/Bot name/), '!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/could not save your changes/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Bot name/)).toHaveValue('Smile Assistant!');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('asks before leaving through an in-app link with unsaved changes', async () => {
    await renderLoaded();
    const user = userEvent.setup();
    const link = document.body.appendChild(document.createElement('a'));
    link.href = '/en/dashboard';
    link.textContent = 'Go to dashboard';

    // Clean: the click is not intercepted.
    const clean = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await user.type(screen.getByLabelText(/Bot name/), '!');
    await user.click(link);

    const dialog = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
    expect(push).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Bot name/)).toHaveValue('Smile Assistant!');

    await user.click(link);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Leave without saving',
      }),
    );
    expect(push).toHaveBeenCalledWith('/en/dashboard');
    link.remove();
  });

  it('does not guard once the changes are saved, nor for modified or external clicks', async () => {
    await renderLoaded();
    const user = userEvent.setup();
    const link = document.body.appendChild(document.createElement('a'));
    link.href = '/en/dashboard';

    await user.type(screen.getByLabelText(/Bot name/), '!');
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    link.href = 'https://other.example/';
    const external = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(external);
    expect(external.defaultPrevented).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Bot settings saved.');
    link.href = '/en/dashboard';
    const afterSave = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(afterSave);
    expect(afterSave.defaultPrevented).toBe(false);
    link.remove();
  });

  it('asks the browser to confirm closing the tab while dirty', async () => {
    await renderLoaded();
    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);

    await userEvent.type(screen.getByLabelText(/Bot name/), '!');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('renders in Arabic', async () => {
    await renderLoaded('ar');
    expect(screen.getByRole('heading', { level: 1, name: 'الأداة والتركيب' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حفظ التغييرات' })).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'معاينة مباشرة' })).toBeInTheDocument();
    });
  });
});
