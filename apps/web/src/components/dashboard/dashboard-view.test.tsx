import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { StatsOverview, StatsRange } from '@docubot/shared';

import { DashboardView } from './dashboard-view';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, children, className }: { href: string; children: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const overview: StatsOverview = {
  conversations: { value: 128, changePct: 18 },
  messagesAnswered: { value: 412, fromDocumentsPct: 93 },
  unanswered: { value: 9, withLead: 6 },
  documents: { value: 5, chunks: 80 },
  topQuestions: [
    { text: 'الكشف بكام؟', count: 34, language: 'AR' },
    { text: 'Do you accept insurance?', count: 21, language: 'EN' },
  ],
  attention: [
    { conversationId: 'c1', question: 'بتعملوا زراعة شعر؟', hasLead: true },
    { conversationId: 'c2', question: 'Do you do braces?', hasLead: false },
  ],
};

const empty: StatsOverview = {
  conversations: { value: 0, changePct: null },
  messagesAnswered: { value: 0, fromDocumentsPct: 0 },
  unanswered: { value: 0, withLead: 0 },
  documents: { value: 0, chunks: 0 },
  topQuestions: [],
  attention: [],
};

function serve(body: (range: StatsRange) => StatsOverview | Response) {
  const ranges: string[] = [];
  server.use(
    http.get(apiUrl('/stats/overview'), ({ request }) => {
      const range = new URL(request.url).searchParams.get('range') as StatsRange;
      ranges.push(range);
      const result = body(range);
      return result instanceof Response ? result : HttpResponse.json(result);
    }),
  );
  return ranges;
}

describe('DashboardView', () => {
  it('shows the four cards, the top questions and the attention list in English', async () => {
    serve(() => overview);
    renderWithIntl(<DashboardView />);

    expect(screen.getByRole('status')).toBeInTheDocument(); // skeleton while loading
    expect(await screen.findByText('128')).toBeInTheDocument();
    expect(screen.getByText('+18% vs last week')).toBeInTheDocument();
    expect(screen.getByText('412')).toBeInTheDocument();
    expect(screen.getByText('93% from documents')).toBeInTheDocument();
    expect(screen.getByText('6 left an email')).toBeInTheDocument();
    expect(screen.getByText('80 chunks indexed')).toBeInTheDocument();

    const questions = screen.getByRole('list', { name: 'Top questions' });
    expect(within(questions).getAllByRole('listitem')).toHaveLength(2);
    expect(within(questions).getByText('الكشف بكام؟').closest('bdi')).not.toBeNull();
    expect(within(questions).getByText('34')).toBeInTheDocument();

    expect(screen.getByText(/بتعملوا زراعة شعر؟/)).toBeInTheDocument();
    expect(screen.getAllByText(/left an email/)).toHaveLength(2); // card note + tag
    expect(screen.getByRole('link', { name: 'Review unanswered' })).toHaveAttribute(
      'href',
      '/conversations?filter=unanswered',
    );
  });

  it('localizes the numbers and notes in Arabic', async () => {
    serve(() => overview);
    renderWithIntl(<DashboardView />, 'ar');

    expect(await screen.findByText('128')).toBeInTheDocument();
    expect(screen.getByText('رسائل تمت الإجابة عنها')).toBeInTheDocument();
    expect(screen.getByText(/93.*من المستندات/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مراجعة الأسئلة بدون إجابة' })).toBeInTheDocument();
  });

  it('refetches with the 30 day range when toggled', async () => {
    const ranges = serve((range) =>
      range === '30d' ? { ...overview, conversations: { value: 500, changePct: null } } : overview,
    );
    const user = userEvent.setup();
    renderWithIntl(<DashboardView />);
    await screen.findByText('128');
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: '30 days' }));

    expect(await screen.findByText('500')).toBeInTheDocument();
    expect(screen.getByText('Nothing to compare with yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(ranges).toEqual(['7d', '30d']);
  });

  it('shows a hint with a link to the playground for a brand new workspace', async () => {
    serve(() => empty);
    renderWithIntl(<DashboardView />);

    expect(
      await screen.findByText('Your stats will appear after your first conversations'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the playground' })).toHaveAttribute(
      'href',
      '/playground',
    );
    expect(screen.queryByText('Top questions')).not.toBeInTheDocument();
  });

  it('keeps the cards when a quiet period has no questions or unanswered items', async () => {
    serve(() => ({
      ...empty,
      conversations: { value: 0, changePct: -100 },
      documents: { value: 2, chunks: 1 },
    }));
    renderWithIntl(<DashboardView />);

    expect(await screen.findByText('No questions in this period yet.')).toBeInTheDocument();
    expect(screen.getByText('No answers yet')).toBeInTheDocument();
    expect(screen.getByText('Every question was answered')).toBeInTheDocument();
    expect(screen.getByText(/Nothing needs your attention/)).toBeInTheDocument();
    expect(screen.getByText('1 chunk indexed')).toBeInTheDocument();
    expect(screen.getByText('-100% vs last week')).toBeInTheDocument();
  });

  it('offers a retry when the stats cannot be loaded', async () => {
    let calls = 0;
    serve(() => {
      calls += 1;
      return calls === 1 ? apiError(500, 'INTERNAL') : overview;
    });
    const user = userEvent.setup();
    renderWithIntl(<DashboardView />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(screen.getByText('128')).toBeInTheDocument();
    });
  });
});
