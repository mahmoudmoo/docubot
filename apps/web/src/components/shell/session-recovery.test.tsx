import { screen, waitFor } from '@testing-library/react';
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, authHandlers } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { SessionRecovery } from './session-recovery';

const replace = vi.fn();
const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

describe('SessionRecovery', () => {
  beforeEach(() => {
    replace.mockClear();
    refresh.mockClear();
    sessionStorage.clear();
  });

  it('renews the session and asks the server to render again', async () => {
    server.use(authHandlers.meOk());
    renderWithIntl(<SessionRecovery />);

    expect(screen.getByText('Restoring your session…')).toBeInTheDocument();
    await waitFor(() => {
      expect(refresh).toHaveBeenCalledTimes(1);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it('logs out and goes to login when the session cannot be renewed', async () => {
    server.use(
      http.get(apiUrl('/auth/me'), () => apiError(401, 'UNAUTHORIZED')),
      http.post(apiUrl('/auth/refresh'), () => apiError(401, 'UNAUTHORIZED')),
      authHandlers.logoutOk(),
    );
    renderWithIntl(<SessionRecovery />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not loop: a second attempt in the same tab gives up', async () => {
    sessionStorage.setItem('docubot:session-recovery', '1');
    server.use(authHandlers.meOk(), authHandlers.logoutOk());
    renderWithIntl(<SessionRecovery />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
