import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { onboardedSession } from '@/test/msw/auth-handlers';

import AppLayout from './layout';

const fetchServerSession = vi.fn();
vi.mock('@/lib/api/server', () => ({
  fetchServerSession: (): unknown => fetchServerSession(),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('@/components/shell/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}));
vi.mock('@/components/shell/session-recovery', () => ({
  SessionRecovery: () => <div data-testid="recovery" />,
}));

async function renderLayout() {
  render(await AppLayout({ children: <p>private</p> }));
}

describe('AppLayout', () => {
  beforeEach(() => {
    fetchServerSession.mockReset();
  });

  it('renders the shell and the page once the server confirmed the session', async () => {
    fetchServerSession.mockResolvedValue({ status: 'ok', session: onboardedSession });

    await renderLayout();

    expect(screen.getByTestId('shell')).toHaveTextContent('private');
  });

  it('never renders protected content for an unconfirmed session', async () => {
    fetchServerSession.mockResolvedValue({ status: 'unauthorized' });

    await renderLayout();

    expect(screen.getByTestId('recovery')).toBeInTheDocument();
    expect(screen.queryByText('private')).not.toBeInTheDocument();
  });

  it('shows an error, not the page, when the API is unavailable', async () => {
    fetchServerSession.mockResolvedValue({ status: 'error' });

    await renderLayout();

    expect(screen.getByRole('alert')).toHaveTextContent('loadError');
    expect(screen.queryByText('private')).not.toBeInTheDocument();
  });
});
