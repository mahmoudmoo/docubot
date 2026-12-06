import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Page from '@/app/[locale]/(app)/knowledge-base/page';
import { documentsHandlers, fakeDocumentsApi, makeDocument } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { pollWhileProcessing, POLL_INTERVAL_MS } from './use-documents';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

describe('pollWhileProcessing', () => {
  it('polls only while a document is processing', () => {
    expect(pollWhileProcessing(undefined)).toBe(false);
    expect(pollWhileProcessing([makeDocument()])).toBe(false);
    expect(pollWhileProcessing([makeDocument(), makeDocument({ status: 'PROCESSING' })])).toBe(
      POLL_INTERVAL_MS,
    );
  });
});

describe('Knowledge base page', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the header, then the documents table (English)', async () => {
    server.use(...fakeDocumentsApi([makeDocument({ name: 'faq.txt' })]).handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });

    expect(screen.getByRole('heading', { level: 1, name: 'Knowledge base' })).toBeInTheDocument();
    expect(screen.getByText('The bot answers only from these sources.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add text / FAQ' })).toBeEnabled();
    expect(screen.getByRole('status', { name: 'Loading documents' })).toBeInTheDocument();

    const table = await screen.findByRole('region', { name: 'Documents' });
    expect(within(table).getByText('faq.txt')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Drop files here or click to upload/ }),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state as a drop zone, and the header button opens the picker', async () => {
    server.use(...fakeDocumentsApi().handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });

    const zone = await screen.findByRole('button', { name: /Drop files here or click to upload/ });
    expect(zone).toHaveAccessibleName(
      'No documents yet — upload your FAQs, price lists or policies. Drop files here or click to upload PDF, DOCX, TXT or MD — up to 4 MB each.',
    );
    const input = screen.getByLabelText<HTMLInputElement>('Upload files', { selector: 'input' });
    const click = vi.spyOn(input, 'click');
    await userEvent.click(screen.getByRole('button', { name: 'Upload files' }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('shows an error with a working retry', async () => {
    server.use(documentsHandlers.listError());
    renderWithIntl(<Page />, 'en', { toasts: true });

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your documents.');
    server.use(...fakeDocumentsApi([makeDocument({ name: 'faq.txt' })]).handlers);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('faq.txt')).toBeInTheDocument();
  });

  it('renders in Arabic', async () => {
    server.use(...fakeDocumentsApi().handlers);
    renderWithIntl(<Page />, 'ar', { toasts: true });

    expect(screen.getByRole('heading', { level: 1, name: 'قاعدة المعرفة' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'رفع ملفات' })).toBeInTheDocument();
    expect(
      await screen.findByText(
        'لا توجد مستندات بعد — ارفع أسئلتك الشائعة أو قوائم الأسعار أو السياسات.',
      ),
    ).toBeInTheDocument();
  });

  it('polls every 3 s while a document is processing and stops once all are done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeDocumentsApi([makeDocument({ status: 'PROCESSING', chunkCount: 0 })]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });

    expect(await screen.findByText('Processing')).toBeInTheDocument();
    expect(api.listCalls).toBe(1);

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
    await waitFor(() => {
      expect(api.listCalls).toBe(2);
    });

    api.documents = [makeDocument({ status: 'READY', chunkCount: 12 })];
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(api.listCalls).toBe(3);

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3));
    expect(api.listCalls).toBe(3);
  });
});
