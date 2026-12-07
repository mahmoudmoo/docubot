import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { fakeWorkspaceApi, freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import { SettingsView } from './settings-view';

const replace = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

async function openDialog(name: string | null = 'Smile Care', locale: 'en' | 'ar' = 'en') {
  server.use(...fakeWorkspaceApi({ ...freshWorkspace, name }).handlers);
  renderWithIntl(<SettingsView />, locale, { toasts: true });
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', {
      name: locale === 'en' ? 'Delete workspace' : 'حذف مساحة العمل',
    }),
  );
  return user;
}

const confirmButton = () => screen.getByRole('button', { name: 'Delete permanently' });
const typedBox = () => screen.getByRole('textbox');

describe('Delete workspace dialog', () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it('warns what is lost and keeps the button disabled until the exact name is typed', async () => {
    const user = await openDialog();
    expect(screen.getByRole('dialog', { name: 'Delete this workspace?' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/can't be undone/)).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();

    await user.type(typedBox(), 'smile care');
    expect(confirmButton()).toBeDisabled();
    await user.clear(typedBox());
    await user.type(typedBox(), 'Smile Care ');
    expect(confirmButton()).toBeDisabled();
    await user.clear(typedBox());
    await user.type(typedBox(), 'Smile Care');
    expect(confirmButton()).toBeEnabled();
  });

  it('deletes with the typed name, then leaves for the landing page', async () => {
    let body: unknown;
    server.use(
      http.delete(apiUrl('/workspace'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openDialog();
    await user.type(typedBox(), 'Smile Care');
    await user.click(confirmButton());

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
    expect(body).toEqual({ confirmName: 'Smile Care' });
  });

  it('stays on the dialog with an alert when the API refuses', async () => {
    server.use(http.delete(apiUrl('/workspace'), () => apiError(500, 'INTERNAL_ERROR')));
    const user = await openDialog();
    await user.type(typedBox(), 'Smile Care');
    await user.click(confirmButton());

    expect(
      await screen.findByText("We couldn't delete the workspace. Please try again."),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(confirmButton()).toBeEnabled();
  });

  it('asks for the account email when the workspace has no name', async () => {
    const user = await openDialog(null);
    expect(within(screen.getByRole('dialog')).getByText('mona@clinic.example')).toBeInTheDocument();
    await user.type(typedBox(), 'mona@clinic.example');
    expect(confirmButton()).toBeEnabled();
  });

  it('is gated the same way in Arabic', async () => {
    const user = await openDialog('Smile Care', 'ar');
    const button = screen.getByRole('button', { name: 'حذف نهائيًا' });
    expect(screen.getByRole('dialog', { name: 'حذف مساحة العمل هذه؟' })).toBeInTheDocument();
    expect(button).toBeDisabled();
    await user.type(screen.getByRole('textbox'), 'Smile Care');
    expect(button).toBeEnabled();
  });

  it('forgets the typed text when closed and reopened', async () => {
    const user = await openDialog();
    await user.type(typedBox(), 'Smile');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Delete workspace' }));
    expect(typedBox()).toHaveValue('');
  });
});
