import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, newSession, onboardedSession } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { AppShell } from './app-shell';

const replace = vi.fn();
let pathname = '/dashboard';
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
  Link: ({ href, ...props }: { href: string } & Record<string, unknown>) => (
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- children arrive through props
    <a href={href} {...props} />
  ),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace }),
}));

const NAV = {
  en: [
    'Dashboard',
    'Knowledge base',
    'Playground',
    'Conversations',
    'Widget & install',
    'Settings',
  ],
  ar: ['لوحة التحكم', 'قاعدة المعرفة', 'ساحة التجربة', 'المحادثات', 'الأداة والتركيب', 'الإعدادات'],
} as const;
/* eslint-disable security/detect-object-injection -- fixed test tables keyed by locale */
const NAV_LABEL = { en: 'Main navigation', ar: 'التنقل الرئيسي' } as const;

const named = {
  ...onboardedSession,
  workspace: { ...onboardedSession.workspace, name: 'Smile Care' },
};

describe('AppShell', () => {
  beforeEach(() => {
    replace.mockClear();
    pathname = '/dashboard';
  });

  it.each(['en', 'ar'] as const)('renders the six navigation items in order (%s)', (locale) => {
    renderWithIntl(<AppShell session={named}>content</AppShell>, locale);

    const nav = screen.getByRole('navigation', { name: NAV_LABEL[locale] });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([...NAV[locale]]);
    expect(screen.getByRole('main')).toHaveTextContent('content');
  });

  it('marks only the current section with aria-current', () => {
    pathname = '/knowledge-base/upload';
    renderWithIntl(<AppShell session={named}>x</AppShell>);

    const nav = screen.getByRole('navigation');
    const current = within(nav).getAllByRole('link', { current: 'page' });
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Knowledge base');
    expect(current[0]).toHaveClass('text-[#3730A3]');
  });

  it('shows the workspace name, with a fallback', () => {
    const { unmount } = renderWithIntl(<AppShell session={named}>x</AppShell>);
    expect(screen.getByText('Smile Care')).toBeInTheDocument();
    unmount();

    renderWithIntl(<AppShell session={onboardedSession}>x</AppShell>);
    expect(screen.getByText('Untitled workspace')).toBeInTheDocument();
  });

  it('links the demo site in a new tab', () => {
    renderWithIntl(<AppShell session={named}>x</AppShell>);

    const demo = screen.getByRole('link', { name: 'View demo site' });
    expect(demo).toHaveAttribute('href', '/demo');
    expect(demo).toHaveAttribute('target', '_blank');
  });

  it('shows the setup banner only while onboarding is unfinished', () => {
    const { unmount } = renderWithIntl(<AppShell session={newSession}>x</AppShell>);
    expect(screen.getByText('Finish setting up your bot')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue setup' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    unmount();

    renderWithIntl(<AppShell session={named}>x</AppShell>);
    expect(screen.queryByText('Finish setting up your bot')).not.toBeInTheDocument();
  });

  it('logs out through the API and goes to the login page', async () => {
    const calls: string[] = [];
    server.use(
      http.post(apiUrl('/auth/logout'), () => {
        calls.push('logout');
        return new Response(null, { status: 204 });
      }),
    );
    renderWithIntl(<AppShell session={named}>x</AppShell>);

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    expect(calls).toEqual(['logout']);
  });

  it('still leaves for the login page when the logout call fails', async () => {
    server.use(http.post(apiUrl('/auth/logout'), () => apiError(500, 'INTERNAL')));
    renderWithIntl(<AppShell session={named}>x</AppShell>);

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  describe('mobile drawer', () => {
    it('opens from the menu button, traps focus, and closes on Escape', async () => {
      const user = userEvent.setup();
      renderWithIntl(<AppShell session={named}>x</AppShell>);
      const trigger = screen.getByRole('button', { name: 'Open menu' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(trigger);

      const dialog = screen.getByRole('dialog', { name: 'Menu' });
      expect(within(dialog).getByRole('navigation')).toBeInTheDocument();
      for (let i = 0; i < 20; i += 1) {
        await user.tab();
        expect(dialog).toContainElement(document.activeElement as HTMLElement);
      }

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });

    it('closes when a link is followed and via the close button', async () => {
      const user = userEvent.setup();
      renderWithIntl(<AppShell session={named}>x</AppShell>);

      await user.click(screen.getByRole('button', { name: 'Open menu' }));
      await user.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Settings' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Open menu' }));
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
