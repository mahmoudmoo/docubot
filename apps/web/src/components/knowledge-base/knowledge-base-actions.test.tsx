import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import Page from '@/app/[locale]/(app)/knowledge-base/page';
import { apiUrl } from '@/test/msw/auth-handlers';
import { documentsHandlers, fakeDocumentsApi, makeDocument } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const faq = makeDocument({ id: 'd1', name: 'faq.txt' });
const prices = makeDocument({ id: 'd2', name: 'prices.pdf', type: 'PDF' });

const openForm = () => userEvent.click(screen.getByRole('button', { name: 'Add text / FAQ' }));

describe('Add text / FAQ card', () => {
  it('opens inline above the table, validates, saves, toasts, resets and closes', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    expect(screen.queryByLabelText(/Question/)).not.toBeInTheDocument();
    await openForm();
    expect(screen.getByRole('button', { name: 'Add text / FAQ' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    // Empty and too short -> field errors, nothing sent.
    await userEvent.click(screen.getByRole('button', { name: 'Save to knowledge base' }));
    expect(screen.getAllByRole('alert').map((node) => node.textContent)).toEqual([
      'Enter at least 3 characters.',
      'Enter at least 3 characters.',
    ]);
    expect(screen.getByLabelText(/Question/)).toBeInvalid();
    expect(api.texts).toEqual([]);

    await userEvent.type(screen.getByLabelText(/Question/), '  Do you do teeth whitening?  ');
    await userEvent.type(screen.getByLabelText(/Answer/), 'Yes, from 800 EGP.');
    await userEvent.click(screen.getByRole('button', { name: 'Save to knowledge base' }));

    expect(
      await screen.findByText('Saved to the knowledge base. Processing it now.'),
    ).toBeVisible();
    expect(api.texts).toEqual([
      { question: 'Do you do teeth whitening?', answer: 'Yes, from 800 EGP.' },
    ]);
    // The new source is in the table, processing; the form is closed and empty on reopening.
    expect(await screen.findByText('FAQ: Do you do teeth whitening?')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Question/)).not.toBeInTheDocument();
    await openForm();
    expect(screen.getByLabelText(/Question/)).toHaveValue('');
    expect(screen.getByLabelText(/Answer/)).toHaveValue('');
  });

  it('rejects an over-long question without calling the API', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');
    await openForm();

    await userEvent.click(screen.getByLabelText(/Question/));
    await userEvent.paste('q'.repeat(301));
    await userEvent.type(screen.getByLabelText(/Answer/), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Save to knowledge base' }));

    expect(await screen.findByText('Use at most 300 characters.')).toBeInTheDocument();
    expect(api.texts).toEqual([]);
  });

  it('shows the API failure and keeps what was typed', async () => {
    server.use(
      documentsHandlers.textError(409, 'DOCUMENT_LIMIT_REACHED'),
      ...fakeDocumentsApi([faq]).handlers,
    );
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');
    await openForm();
    await userEvent.type(screen.getByLabelText(/Question/), 'Open on Friday?');
    await userEvent.type(screen.getByLabelText(/Answer/), 'Yes.');
    await userEvent.click(screen.getByRole('button', { name: 'Save to knowledge base' }));

    expect(
      await screen.findByText('You have reached the limit of 20 documents.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Question/)).toHaveValue('Open on Friday?');
  });

  it('shows a generic error for any other failure', async () => {
    server.use(
      documentsHandlers.textError(500, 'INTERNAL_ERROR'),
      ...fakeDocumentsApi([faq]).handlers,
    );
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');
    await openForm();
    await userEvent.type(screen.getByLabelText(/Question/), 'Open on Friday?');
    await userEvent.type(screen.getByLabelText(/Answer/), 'Yes.');
    await userEvent.click(screen.getByRole('button', { name: 'Save to knowledge base' }));

    expect(
      await screen.findByText('We could not save this. Please try again.'),
    ).toBeInTheDocument();
  });

  it('validates in Arabic', async () => {
    server.use(...fakeDocumentsApi([faq]).handlers);
    renderWithIntl(<Page />, 'ar', { toasts: true });
    await screen.findByText('faq.txt');
    await userEvent.click(screen.getByRole('button', { name: 'إضافة نص / أسئلة شائعة' }));
    await userEvent.click(screen.getByRole('button', { name: 'حفظ في قاعدة المعرفة' }));

    expect(screen.getAllByRole('alert').map((node) => node.textContent)).toEqual([
      'أدخل 3 أحرف على الأقل.',
      'أدخل 3 أحرف على الأقل.',
    ]);
  });

  it('closes by toggling the header button', async () => {
    server.use(...fakeDocumentsApi([faq]).handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');
    await openForm();
    await openForm();
    expect(screen.queryByLabelText(/Question/)).not.toBeInTheDocument();
  });
});

describe('Delete', () => {
  const rowOf = (name: string) => {
    const row = screen
      .getAllByRole('row')
      .find((candidate) => candidate.textContent.includes(name));
    if (!row) throw new Error(`no row for ${name}`);
    return row;
  };

  it('asks first, then removes the row and tells the API', async () => {
    const api = fakeDocumentsApi([faq, prices]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(within(rowOf('faq.txt')).getByRole('button', { name: /^Delete/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Delete this source?');
    expect(dialog).toHaveTextContent(/Delete .faq\.txt.\? The bot will no longer use it\./);
    expect(api.deleted).toEqual([]);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByText('faq.txt')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.deleted).toEqual(['d1']);
    expect(screen.getByText('prices.pdf')).toBeInTheDocument();
  });

  it('cancelling keeps the row and calls nothing', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: /^Delete/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('faq.txt')).toBeInTheDocument();
    expect(api.deleted).toEqual([]);
  });

  it('puts the row back and shows an error when the API fails (rollback)', async () => {
    server.use(documentsHandlers.deleteError(), ...fakeDocumentsApi([faq, prices]).handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(within(rowOf('faq.txt')).getByRole('button', { name: /^Delete/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );

    expect(
      await screen.findByText(/Could not delete .*faq\.txt.* It was restored\./),
    ).toBeInTheDocument();
    expect(screen.getByText('faq.txt')).toBeInTheDocument();
    expect(screen.getByText('prices.pdf')).toBeInTheDocument();
  });

  it('renders the confirmation in Arabic', async () => {
    server.use(...fakeDocumentsApi([faq]).handlers);
    renderWithIntl(<Page />, 'ar', { toasts: true });
    await screen.findByText('faq.txt');
    await userEvent.click(screen.getByRole('button', { name: /^حذف / }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('لن يستخدمه البوت بعد الآن.');
  });
});

describe('Re-index', () => {
  it('switches the badge to Processing at once and calls the API', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('Ready');

    await userEvent.click(screen.getByRole('button', { name: /^Re-index .*faq.txt/ }));

    expect(await screen.findByText('Processing')).toBeInTheDocument();
    expect(api.reindexed).toEqual(['d1']);
    expect(screen.getByRole('button', { name: /^Re-index .*faq.txt/ })).toBeDisabled();
  });

  it('restores the previous status and explains when the API answers 409', async () => {
    server.use(
      documentsHandlers.reindexError(409, 'CONFLICT'),
      ...fakeDocumentsApi([faq]).handlers,
    );
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('Ready');

    await userEvent.click(screen.getByRole('button', { name: /^Re-index .*faq.txt/ }));

    expect(await screen.findByText(/faq\.txt.* is already being processed\./)).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('restores the previous status and shows a generic error on other failures', async () => {
    server.use(
      documentsHandlers.reindexError(500, 'INTERNAL_ERROR'),
      ...fakeDocumentsApi([faq]).handlers,
    );
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('Ready');

    await userEvent.click(screen.getByRole('button', { name: /^Re-index .*faq.txt/ }));

    expect(
      await screen.findByText(/Could not re-index .*faq\.txt.* Please try again\./),
    ).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });
});

describe('Re-index all', () => {
  const failed = makeDocument({ id: 'd3', name: 'old.txt', status: 'FAILED', error: 'TIMEOUT' });

  it('asks first, then re-indexes every ready source and leaves the others alone', async () => {
    const api = fakeDocumentsApi([faq, prices, failed]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: 'Re-index all' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Every ready source (2) will be processed again');
    expect(api.reindexAllCalls).toBe(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Re-index all' }));

    expect(
      await screen.findByText(
        'Re-indexing started. Each source shows Ready again when it is done.',
      ),
    ).toBeInTheDocument();
    expect(api.reindexAllCalls).toBe(1);
    await waitFor(() => {
      expect(screen.getAllByText('Processing')).toHaveLength(2);
    });
    expect(screen.getByText('Failed')).toBeInTheDocument();
    // Nothing is READY any more, so the header action is gone.
    expect(screen.queryByRole('button', { name: 'Re-index all' })).not.toBeInTheDocument();
  });

  it('cancelling calls nothing', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: 'Re-index all' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(api.reindexAllCalls).toBe(0);
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('is hidden while no source is ready', async () => {
    server.use(...fakeDocumentsApi([failed]).handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('old.txt');

    expect(screen.queryByRole('button', { name: 'Re-index all' })).not.toBeInTheDocument();
  });

  it('says so when the API found nothing ready any more', async () => {
    server.use(
      http.post(apiUrl('/documents/reindex'), () => HttpResponse.json([], { status: 202 })),
      ...fakeDocumentsApi([faq]).handlers,
    );
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: 'Re-index all' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Re-index all' }),
    );

    expect(await screen.findByText('No ready sources to re-index.')).toBeInTheDocument();
  });

  it('restores the statuses and shows an error when the API fails', async () => {
    server.use(documentsHandlers.reindexAllError(), ...fakeDocumentsApi([faq]).handlers);
    renderWithIntl(<Page />, 'en', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: 'Re-index all' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Re-index all' }),
    );

    expect(
      await screen.findByText('Could not start re-indexing. Please try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('works in Arabic', async () => {
    const api = fakeDocumentsApi([faq]);
    server.use(...api.handlers);
    renderWithIntl(<Page />, 'ar', { toasts: true });
    await screen.findByText('faq.txt');

    await userEvent.click(screen.getByRole('button', { name: 'إعادة فهرسة الكل' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('ستتم معالجة كل المصادر الجاهزة (1) من جديد');
    await userEvent.click(within(dialog).getByRole('button', { name: 'إعادة فهرسة الكل' }));

    expect(await screen.findByText(/بدأت إعادة الفهرسة/)).toBeInTheDocument();
    expect(api.reindexAllCalls).toBe(1);
  });
});
