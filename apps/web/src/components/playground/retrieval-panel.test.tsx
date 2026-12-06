import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';
import type { ChatDebugEvent } from '@docubot/shared';

import { formatScore, RetrievalPanel } from './retrieval-panel';

const chunk = (
  overrides: Partial<ChatDebugEvent['chunks'][number]>,
): ChatDebugEvent['chunks'][number] => ({
  chunkId: 'k1',
  documentId: 'd1',
  documentName: 'insurance-partners.pdf',
  score: 0.89,
  preview: 'Accepted insurance partners: MedNet, GlobeMed, AXA.',
  ...overrides,
});

describe('formatScore', () => {
  it('shows two decimals', () => {
    expect(formatScore(0.7)).toBe('0.70');
    expect(formatScore(0.8912)).toBe('0.89');
  });
});

describe('RetrievalPanel', () => {
  it('shows an empty state before the first question (English)', () => {
    renderWithIntl(<RetrievalPanel retrieval={null} />);

    expect(screen.getByRole('heading', { name: 'Retrieval details' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Chunks found for the last question. Below 0.60 similarity the bot says it doesn't know.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Ask a question to see which chunks the bot found and how similar they are.',
      ),
    ).toBeInTheDocument();
  });

  it('lists chunks with green scores at or above the threshold', () => {
    renderWithIntl(
      <RetrievalPanel
        retrieval={{
          threshold: 0.7,
          chunks: [
            chunk({}),
            chunk({ chunkId: 'k2', documentName: 'faq.txt', score: 0.7, preview: 'FAQ' }),
          ],
        }}
      />,
    );

    const items = screen.getAllByTestId('retrieval-chunk');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('insurance-partners.pdf');
    expect(screen.getByText('0.89')).toHaveClass('text-success');
    expect(screen.getByText('0.89')).toHaveTextContent('0.89, above the threshold');
    expect(screen.getByText('0.70')).toHaveClass('text-success');
    expect(screen.getByText('Accepted insurance partners: MedNet, GlobeMed, AXA.')).toHaveAttribute(
      'dir',
      'ltr',
    );
    expect(screen.queryByText(/so the bot does not answer/)).not.toBeInTheDocument();
  });

  it('marks scores below the threshold amber and explains the fallback (Arabic)', () => {
    renderWithIntl(
      <RetrievalPanel
        retrieval={{
          threshold: 0.7,
          chunks: [
            chunk({ documentName: 'faq.txt', score: 0.41, preview: 'الكشف بكام؟ 300 جنيه' }),
          ],
        }}
      />,
      'ar',
    );

    expect(screen.getByRole('heading', { name: 'تفاصيل البحث' })).toBeInTheDocument();
    const score = screen.getByText('0.41');
    expect(score).toHaveClass('text-warning');
    expect(score).toHaveTextContent('0.41, أقل من الحد');
    expect(screen.getByText('الكشف بكام؟ 300 جنيه')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText(/أفضل نتيجة أقل من حد 0.70/)).toBeInTheDocument();
  });

  it('says so when the knowledge base had nothing to retrieve', () => {
    renderWithIntl(<RetrievalPanel retrieval={{ threshold: 0.75, chunks: [] }} />);
    expect(
      screen.getByText('No chunks found. Add documents to the knowledge base first.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Below 0.75 similarity/)).toBeInTheDocument();
  });
});
