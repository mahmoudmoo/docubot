import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { makeDocument } from '@/test/msw/documents-handlers';
import { renderWithIntl } from '@/test/render';

import { DocumentStatusBadge } from './document-status-badge';
import { DocumentsTable } from './documents-table';

const documents = [
  makeDocument({ id: 'a', name: 'prices-2026.pdf', type: 'PDF', status: 'READY', chunkCount: 24 }),
  makeDocument({ id: 'b', name: 'booking-policy.docx', type: 'DOCX', status: 'PROCESSING' }),
  makeDocument({
    id: 'c',
    name: 'scan.pdf',
    type: 'PDF',
    status: 'FAILED',
    error: 'NO_TEXT_FOUND',
    chunkCount: 0,
    createdAt: '2026-12-02T10:00:00.000Z',
  }),
  makeDocument({ id: 'd', name: 'clinic.md', type: 'MD' }),
];

function rowOf(name: string): HTMLElement {
  const row = screen.getAllByRole('row').find((candidate) => candidate.textContent.includes(name));
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}

const noop = () => undefined;

describe('DocumentsTable', () => {
  it('shows source, type, status, chunks and a localized date (English)', () => {
    renderWithIntl(<DocumentsTable documents={documents} onReindex={noop} onDelete={noop} />);

    expect(screen.getByRole('region', { name: 'Documents' })).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['Source', 'Type', 'Status', 'Chunks', 'Added', 'Actions']);

    const ready = within(rowOf('prices-2026.pdf'));
    expect(ready.getByText('PDF')).toBeInTheDocument();
    expect(ready.getByText('Ready')).toBeInTheDocument();
    expect(ready.getByText('24')).toBeInTheDocument();
    expect(ready.getByText('Dec 4')).toHaveAttribute('dateTime', '2026-12-04T10:00:00.000Z');

    const processing = within(rowOf('booking-policy.docx'));
    expect(processing.getByText('Word')).toBeInTheDocument();
    expect(processing.getByText('Processing')).toBeInTheDocument();
    expect(processing.getByText('—')).toBeInTheDocument();
    expect(processing.getByText('Not counted yet')).toHaveClass('sr-only');

    expect(within(rowOf('scan.pdf')).getByText('Dec 2')).toBeInTheDocument();
    expect(within(rowOf('clinic.md')).getByText('Markdown')).toBeInTheDocument();
  });

  it('explains a failure in a tooltip that keyboard users can reach', () => {
    renderWithIntl(<DocumentsTable documents={documents} onReindex={noop} onDelete={noop} />);
    const failed = within(rowOf('scan.pdf')).getByRole('button', { name: 'Failed' });

    expect(failed).toHaveAccessibleDescription(
      'No text found. Scanned PDFs need to be converted to text first.',
    );
    act(() => {
      failed.focus();
    });
    expect(failed).toHaveFocus();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('renders statuses, types and dates in Arabic', () => {
    renderWithIntl(<DocumentsTable documents={documents} onReindex={noop} onDelete={noop} />, 'ar');

    expect(screen.getByRole('region', { name: 'المستندات' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'المصدر',
      'النوع',
      'الحالة',
      'الأجزاء',
      'تاريخ الإضافة',
      'الإجراءات',
    ]);
    const ready = within(rowOf('prices-2026.pdf'));
    expect(ready.getByText('جاهز')).toBeInTheDocument();
    expect(ready.getByText(/ديسمبر/)).toBeInTheDocument();
    expect(within(rowOf('booking-policy.docx')).getByText('قيد المعالجة')).toBeInTheDocument();
    expect(within(rowOf('scan.pdf')).getByRole('button', { name: 'فشل' })).toBeInTheDocument();
  });
});

describe('DocumentsTable row actions', () => {
  it('visually hides the Actions header but keeps it for screen readers', () => {
    renderWithIntl(<DocumentsTable documents={documents} onReindex={noop} onDelete={noop} />);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByText('Actions')).toHaveClass('sr-only');
  });

  it('calls back with the row document, and disables Re-index while it is processing', async () => {
    const onReindex = vi.fn();
    const onDelete = vi.fn();
    renderWithIntl(
      <DocumentsTable documents={documents} onReindex={onReindex} onDelete={onDelete} />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^Re-index .*prices-2026\.pdf/ }));
    expect(onReindex).toHaveBeenCalledWith(documents[0]);
    await userEvent.click(screen.getByRole('button', { name: /^Delete .*scan\.pdf/ }));
    expect(onDelete).toHaveBeenCalledWith(documents[2]);

    expect(screen.getByRole('button', { name: /^Re-index .*booking-policy\.docx/ })).toBeDisabled();
  });

  it('labels the actions in Arabic', () => {
    renderWithIntl(<DocumentsTable documents={documents} onReindex={noop} onDelete={noop} />, 'ar');
    expect(screen.getAllByRole('button', { name: /^إعادة الفهرسة / })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /^حذف / })).toHaveLength(4);
  });
});

describe('DocumentStatusBadge', () => {
  it.each([
    ['EXTRACTION_TIMEOUT', 'Reading this file took too long.'],
    ['EXTRACTION_FAILED', 'This file could not be read.'],
    ['ENQUEUE_FAILED', 'Processing could not start. Upload the file again.'],
    ['EMBEDDING_FAILED', 'The AI service could not process this file. Try again later.'],
    ['TIMEOUT', 'Processing took too long. Try again later.'],
    ['INGESTION_FAILED', 'Processing failed. Try again later.'],
    ['SOMETHING_NEW', 'Processing failed.'],
    [null, 'Processing failed.'],
  ])('describes the failure %s', (error, text) => {
    renderWithIntl(<DocumentStatusBadge document={{ status: 'FAILED', error }} />);
    expect(screen.getByRole('button', { name: 'Failed' })).toHaveAccessibleDescription(text);
  });

  it('explains ingestion failures in Arabic too', () => {
    renderWithIntl(
      <DocumentStatusBadge document={{ status: 'FAILED', error: 'EMBEDDING_FAILED' }} />,
      'ar',
    );
    expect(screen.getByRole('button', { name: 'فشل' })).toHaveAccessibleDescription(
      'تعذّر على خدمة الذكاء الاصطناعي معالجة هذا الملف. حاول مرة أخرى لاحقًا.',
    );
  });
});
