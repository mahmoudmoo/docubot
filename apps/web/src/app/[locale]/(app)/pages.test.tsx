import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { server } from '@/test/msw/server';
import { fakeWorkspaceApi } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import Settings from './settings/page';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe('settings route', () => {
  it('renders the settings page', async () => {
    server.use(...fakeWorkspaceApi().handlers);
    renderWithIntl(<Settings />, 'en', { toasts: true });

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Company name')).toBeInTheDocument();
  });
});
