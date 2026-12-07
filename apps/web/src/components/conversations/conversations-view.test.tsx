import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Page from '@/app/[locale]/(app)/conversations/page';
import {
  conversationsHandlers,
  detailOf,
  fakeConversationsApi,
  makeSummary,
} from '@/test/msw/conversations-handlers';
import { fakeDocumentsApi } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { ConversationMessage } from '@docubot/shared';

// A tiny in-memory router: `push`/`replace` change the URL and notify `useSearchParams`.
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { search: '', history: [] as string[] };
  const set = (href: string, mode: 'push' | 'replace') => {
    state.search = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
    state.history.push(`${mode}:${href}`);
    listeners.forEach((listener) => {
      listener();
    });
  };
  return { listeners, state, set };
});
vi.mock('next/navigation', async () => {
  const react = await import('react');
  return {
    useSearchParams: () => {
      const search = react.useSyncExternalStore(
        (listener) => {
          nav.listeners.add(listener);
          return () => nav.listeners.delete(listener);
        },
        () => nav.state.search,
        () => nav.state.search,
      );
      return new URLSearchParams(search);
    },
  };
});
const router = vi.hoisted(() => ({
  push: (href: string) => {
    act(() => {
      nav.set(href, 'push');
    });
  },
  replace: (href: string) => {
    act(() => {
      nav.set(href, 'replace');
    });
  },
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/conversations',
}));

function setDesktop(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const arabic = makeSummary({
  id: 'c1042',
  number: 1042,
  displayNumber: '#1042',
  firstQuestion: 'بتقبلوا تأمين ميدنت؟',
  language: 'ar',
});
const english = makeSummary({
  id: 'c1041',
  number: 1041,
  displayNumber: '#1041',
  lastMessageAt: new Date(Date.now() - 18 * 60_000).toISOString(),
});
const lead = makeSummary({
  id: 'c1040',
  number: 1040,
  displayNumber: '#1040',
  firstQuestion: 'بتعملوا زراعة شعر؟',
  language: 'ar',
  status: 'UNANSWERED',
  leadEmail: 'visitor@example.com',
  source: 'PLAYGROUND',
});
const negative = makeSummary({
  id: 'c1039',
  number: 1039,
  displayNumber: '#1039',
  firstQuestion: 'How much is a root canal?',
  hasNegativeFeedback: true,
});
const all = [arabic, english, lead, negative];

beforeEach(() => {
  nav.state.search = '';
  nav.state.history = [];
  setDesktop(true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('Conversations page', () => {
  it('lists conversations with badges, counts and the first one open on desktop', async () => {
    const api = fakeConversationsApi(all);
    server.use(...api.handlers);
    renderWithIntl(<Page />);

    expect(screen.getByRole('heading', { level: 1, name: 'Conversations' })).toBeInTheDocument();
    expect(await screen.findByText('بتقبلوا تأمين ميدنت؟')).toBeInTheDocument();
    expect(screen.getByText('بتقبلوا تأمين ميدنت؟').tagName).toBe('BDI');
    expect(screen.getByText('#1042 · AR')).toBeInTheDocument();
    expect(screen.getByText('Do you offer teeth whitening?')).toBeInTheDocument();
    expect(screen.getAllByText('Answered').length).toBeGreaterThan(0);
    expect(await screen.findByRole('button', { name: 'Unanswered (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All (4)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Negative feedback (1)' })).toBeInTheDocument();

    // The newest conversation is shown without a redirect, so Back never steps over one.
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Conversation #1042' }),
    ).toBeVisible();
    expect(nav.state.history).toEqual([]);
  });

  it('shows the relative time in the UI language', async () => {
    server.use(...fakeConversationsApi([arabic]).handlers);
    renderWithIntl(<Page />, 'ar');
    const list = await screen.findByRole('list', { name: 'المحادثات' });
    expect(within(list).getByText(/دقيقتين|2 د|منذ/)).toBeInTheDocument();
  });

  it('switches the filter through the URL and clears the open conversation', async () => {
    const api = fakeConversationsApi(all);
    server.use(...api.handlers);
    nav.state.search = 'c=c1041';
    renderWithIntl(<Page />);
    await screen.findByRole('heading', { level: 2, name: 'Conversation #1041' });

    await userEvent.click(screen.getByRole('button', { name: /^Unanswered/ }));

    expect(nav.state.history.at(0)).toBe('push:/conversations?filter=unanswered');
    expect(await screen.findByText('بتعملوا زراعة شعر؟')).toBeInTheDocument();
    expect(screen.queryByText('Do you offer teeth whitening?')).not.toBeInTheDocument();
    expect(api.listCalls).toContain('?filter=unanswered');
    // Desktop shows the first match.
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Conversation #1040' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: /^Unanswered/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('selects a conversation, highlights the row and renders messages with their own direction', async () => {
    const base = detailOf(arabic);
    const details = {
      c1042: detailOf(arabic, {
        messages: [
          {
            ...(base.messages[0] as ConversationMessage),
            content: 'بتقبلوا تأمين ميدنت؟',
            language: 'ar',
          },
          {
            ...(base.messages[1] as ConversationMessage),
            content: 'أيوه، بنتعامل مع ميدنت.',
            language: 'ar',
            sources: [{ documentId: 'd1', documentName: 'insurance-partners.pdf', score: 0.9 }],
            feedback: 'DOWN',
          },
        ],
      }),
    };
    server.use(...fakeConversationsApi(all, details).handlers);
    renderWithIntl(<Page />);
    await screen.findByText('Do you offer teeth whitening?');

    await userEvent.click(screen.getByText('Do you offer teeth whitening?'));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Conversation #1041' }),
    ).toBeVisible();
    expect(nav.state.search).toBe('c=c1041');
    const list = screen.getByRole('list', { name: 'Conversations' });
    expect(
      within(list).getByText('Do you offer teeth whitening?').closest('button'),
    ).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Yes, from 800 EGP.').closest('[dir]')).toHaveAttribute('dir', 'ltr');

    await userEvent.click(within(list).getByText('بتقبلوا تأمين ميدنت؟'));
    const answer = await screen.findByText('أيوه، بنتعامل مع ميدنت.');
    expect(answer.closest('[dir]')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('message-source')).toHaveTextContent(
      'المصدر: insurance-partners.pdf',
    );
    expect(screen.getByTestId('message-feedback')).toHaveTextContent(
      'Visitor marked this as not helpful',
    );
  });

  it('shows the lead note with a mailto link and pre-fills the FAQ form', async () => {
    const docs = fakeDocumentsApi([]);
    server.use(...fakeConversationsApi(all).handlers, ...docs.handlers);
    nav.state.search = 'filter=unanswered&c=c1040';
    renderWithIntl(<Page />, 'en', { toasts: true });

    const note = await screen.findByTestId('lead-note');
    expect(note).toHaveTextContent(
      'Visitor left their email: visitor@example.com — reply to them, then add the answer to your knowledge base.',
    );
    expect(within(note).getByRole('link', { name: 'visitor@example.com' })).toHaveAttribute(
      'href',
      'mailto:visitor@example.com',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add answer to knowledge base' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add answer to knowledge base' });
    expect(within(dialog).getByLabelText(/Question/)).toHaveValue('بتعملوا زراعة شعر؟');

    await userEvent.type(within(dialog).getByLabelText(/Answer/), 'Yes, we do hair transplants.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save to knowledge base' }));

    expect(
      await screen.findByText('Saved to the knowledge base. Processing it now.'),
    ).toBeVisible();
    expect(docs.texts).toEqual([
      { question: 'بتعملوا زراعة شعر؟', answer: 'Yes, we do hair transplants.' },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders markup and odd emails as text', async () => {
    const hostile = makeSummary({
      id: 'x1',
      firstQuestion: '<img src=x onerror=alert(1)>',
      status: 'UNANSWERED',
      leadEmail: 'a b"><b>@evil.test',
    });
    server.use(...fakeConversationsApi([hostile]).handlers);
    nav.state.search = 'c=x1';
    const { container } = renderWithIntl(<Page />);

    const note = await screen.findByTestId('lead-note');
    expect(container.querySelector('img')).toBeNull();
    expect(note.querySelector('b')).toBeNull();
    expect(note.querySelector('a')?.getAttribute('href')).toBe(
      'mailto:a%20b%22%3E%3Cb%3E@evil.test',
    );
    expect(screen.getAllByText('<img src=x onerror=alert(1)>').length).toBeGreaterThan(0);
  });

  it('loads further pages with the cursor', async () => {
    const api = fakeConversationsApi(all);
    server.use(...api.handlers);
    renderWithIntl(<Page />);
    await screen.findByText('Do you offer teeth whitening?');
    expect(screen.queryByText('How much is a root canal?')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('How much is a root canal?')).toBeInTheDocument();
    expect(api.listCalls).toEqual(['?filter=all', '?filter=all&cursor=2']);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('fetches the next page when the sentinel scrolls into view', async () => {
    let trigger: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof trigger) {
          trigger = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const api = fakeConversationsApi(all);
    server.use(...api.handlers);
    renderWithIntl(<Page />);
    await screen.findByText('Do you offer teeth whitening?');

    act(() => {
      trigger([{ isIntersecting: true }]);
    });

    expect(await screen.findByText('How much is a root canal?')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it.each([
    ['all', 'No conversations yet'],
    ['unanswered', 'No unanswered questions'],
    ['negative', 'No negative feedback'],
  ])('shows an empty state for the %s filter', async (filter, title) => {
    server.use(...fakeConversationsApi([]).handlers);
    nav.state.search = `filter=${filter}`;
    renderWithIntl(<Page />);
    expect(await screen.findByText(title)).toBeInTheDocument();
  });

  it('shows a loading skeleton, then an error with retry for the list', async () => {
    server.use(conversationsHandlers.listError());
    renderWithIntl(<Page />);
    expect(screen.getByRole('status', { name: 'Loading conversations' })).toBeInTheDocument();
    expect(await screen.findByText('We could not load your conversations.')).toBeInTheDocument();

    server.use(...fakeConversationsApi(all).handlers);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Do you offer teeth whitening?')).toBeInTheDocument();
  });

  it('shows an error for the detail', async () => {
    server.use(...fakeConversationsApi(all).handlers);
    server.use(conversationsHandlers.detailError());
    nav.state.search = 'c=c1041';
    renderWithIntl(<Page />);
    expect(await screen.findByText('We could not load this conversation.')).toBeInTheDocument();
  });

  it('on mobile shows the list first, then the detail with a back button', async () => {
    setDesktop(false);
    server.use(...fakeConversationsApi(all).handlers);
    renderWithIntl(<Page />);
    await screen.findByText('Do you offer teeth whitening?');
    // No auto-selection on mobile.
    expect(nav.state.history).toEqual([]);
    expect(screen.getByText('Select a conversation to read it.')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Do you offer teeth whitening?'));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Conversation #1041' }),
    ).toBeInTheDocument();
    expect(nav.state.search).toBe('c=c1041');

    await userEvent.click(screen.getByRole('button', { name: 'Back to conversations' }));
    expect(nav.state.search).toBe('');
    expect(nav.state.history.at(-1)).toBe('push:/conversations');
  });
});
