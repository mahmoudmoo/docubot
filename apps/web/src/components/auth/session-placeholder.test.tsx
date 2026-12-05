import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, authHandlers } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { SessionPlaceholder } from './session-placeholder';

const replace = vi.fn();
const router = { replace };
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }));
vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button type="button">switch</button>,
}));

describe('SessionPlaceholder', () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it('loads the current user and greets them (en)', async () => {
    server.use(authHandlers.meOk());
    renderWithIntl(<SessionPlaceholder title="Dashboard" />, 'en');

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(await screen.findByText('Signed in as Mona Adel.')).toBeInTheDocument();
  });

  it('greets in Arabic', async () => {
    server.use(authHandlers.meOk());
    renderWithIntl(<SessionPlaceholder title="لوحة التحكم" />, 'ar');

    expect(await screen.findByText('مسجّل الدخول باسم Mona Adel.')).toBeInTheDocument();
  });

  it('shows an error state when the session cannot be loaded', async () => {
    server.use(http.get(apiUrl('/auth/me'), () => apiError(500, 'INTERNAL_ERROR')));
    renderWithIntl(<SessionPlaceholder title="Dashboard" />, 'en');

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your account.');
  });

  it('redirects to login when the session is gone and cannot be refreshed', async () => {
    server.use(
      http.get(apiUrl('/auth/me'), () => apiError(401, 'UNAUTHORIZED')),
      http.post(apiUrl('/auth/refresh'), () => apiError(401, 'UNAUTHORIZED')),
    );
    renderWithIntl(<SessionPlaceholder title="Dashboard" />, 'en');

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  it('logs out and goes to the login page', async () => {
    const logout = vi.fn(() => new Response(null, { status: 204 }));
    server.use(authHandlers.meOk(), http.post(apiUrl('/auth/logout'), logout));
    renderWithIntl(<SessionPlaceholder title="Dashboard" />, 'en');
    await screen.findByText('Signed in as Mona Adel.');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    expect(logout).toHaveBeenCalled();
  });
});
