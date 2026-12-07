import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { fakeWorkspaceApi, freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import { SettingsView } from './settings-view';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const EN = {
  open: 'Change password',
  current: 'Current password',
  next: 'New password',
  confirm: 'Confirm new password',
  submit: 'Update password',
};

async function openDialog(locale: 'en' | 'ar' = 'en') {
  server.use(...fakeWorkspaceApi({ ...freshWorkspace, name: 'Smile Care' }).handlers);
  renderWithIntl(<SettingsView />, locale, { toasts: true });
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: locale === 'en' ? EN.open : 'تغيير كلمة المرور' }),
  );
  return user;
}

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  values: { current?: string; next?: string; confirm?: string },
) {
  if (values.current !== undefined)
    await user.type(screen.getByLabelText(EN.current), values.current);
  if (values.next !== undefined) await user.type(screen.getByLabelText(EN.next), values.next);
  if (values.confirm !== undefined)
    await user.type(screen.getByLabelText(EN.confirm), values.confirm);
}

describe('Change password dialog', () => {
  it('opens as a dialog with the three fields and the strength hint', async () => {
    await openDialog();
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText(EN.current)).toHaveAttribute('type', 'password');
    expect(screen.getByText(/At least 8 characters/)).toBeInTheDocument();
  });

  it('rates the new password while typing', async () => {
    const user = await openDialog();
    expect(screen.queryByText(/Password strength/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(EN.next), 'abc');
    expect(screen.getByText('Password strength: Weak')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(EN.next));
    await user.type(screen.getByLabelText(EN.next), 'correct horse battery staple');
    expect(screen.getByText('Password strength: Strong')).toBeInTheDocument();
  });

  it('validates every field before calling the API (en)', async () => {
    let called = false;
    server.use(
      http.patch(apiUrl('/account/password'), () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openDialog();
    await fillForm(user, { next: 'short', confirm: 'different' });
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('validates in Arabic', async () => {
    const user = await openDialog('ar');
    await user.click(screen.getByRole('button', { name: 'تحديث كلمة المرور' }));
    expect(await screen.findByText('اكتب كلمة مرورك الحالية.')).toBeInTheDocument();
    expect(screen.getByText('استخدم 8 أحرف على الأقل.')).toBeInTheDocument();
  });

  it('sends only current and new password, toasts and closes on success', async () => {
    let body: unknown;
    server.use(
      http.patch(apiUrl('/account/password'), async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = await openDialog();
    await fillForm(user, {
      current: 'old-password-1',
      next: 'new-password-2',
      confirm: 'new-password-2',
    });
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(
      await screen.findByText('Password updated. Your other devices were signed out.'),
    ).toBeInTheDocument();
    expect(body).toEqual({ currentPassword: 'old-password-1', newPassword: 'new-password-2' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows a wrong current password on its field (400, not a session problem)', async () => {
    server.use(
      http.patch(apiUrl('/account/password'), () => apiError(400, 'INVALID_CURRENT_PASSWORD')),
    );
    const user = await openDialog();
    await fillForm(user, {
      current: 'wrong-wrong-1',
      next: 'new-password-2',
      confirm: 'new-password-2',
    });
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(await screen.findByText('The current password is incorrect.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('flags an unchanged password on the new-password field', async () => {
    server.use(http.patch(apiUrl('/account/password'), () => apiError(400, 'PASSWORD_UNCHANGED')));
    const user = await openDialog();
    await fillForm(user, {
      current: 'same-password-1',
      next: 'same-password-1',
      confirm: 'same-password-1',
    });
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(
      await screen.findByText('Choose a password different from the current one.'),
    ).toBeInTheDocument();
  });

  it('explains rate limiting and generic failures', async () => {
    server.use(http.patch(apiUrl('/account/password'), () => apiError(429, 'RATE_LIMITED')));
    const user = await openDialog();
    await fillForm(user, {
      current: 'old-password-1',
      next: 'new-password-2',
      confirm: 'new-password-2',
    });
    await user.click(screen.getByRole('button', { name: EN.submit }));
    expect(
      await screen.findByText('Too many attempts. Please try again in an hour.'),
    ).toBeInTheDocument();

    server.use(http.patch(apiUrl('/account/password'), () => apiError(500, 'INTERNAL_ERROR')));
    await user.click(screen.getByRole('button', { name: EN.submit }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
  });

  it('starts empty every time it is opened', async () => {
    const user = await openDialog();
    await fillForm(user, { current: 'old-password-1' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: EN.open }));
    expect(screen.getByLabelText(EN.current)).toHaveValue('');
  });
});
