import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { fakeDocumentsApi, makeDocument } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';
import { freshWorkspace } from '@/test/msw/workspace-handlers';
import { renderWithIntl } from '@/test/render';

import { DocumentsStep } from './documents-step';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

function renderStep(locale: 'en' | 'ar' = 'en') {
  const onContinue = vi.fn(() => Promise.resolve());
  const setCanContinue = vi.fn();
  renderWithIntl(
    <DocumentsStep
      workspace={{ ...freshWorkspace, onboardingStep: 2 }}
      formId="step-form"
      onContinue={onContinue}
      setCanContinue={setCanContinue}
    />,
    locale,
  );
  return { onContinue, setCanContinue };
}

describe('DocumentsStep', () => {
  it('keeps Continue disabled without documents and lets the owner skip', async () => {
    server.use(...fakeDocumentsApi().handlers);
    const { onContinue, setCanContinue } = renderStep();

    expect(
      screen.getByText(
        'FAQs, price lists, policies, guides. PDF, DOCX, TXT or MD — up to 4 MB each.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^Drop files here or click to upload/ }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(setCanContinue).toHaveBeenLastCalledWith(false);
    });
    expect(screen.queryByRole('list', { name: 'Uploaded documents' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('lists uploaded documents with their status and enables Continue', async () => {
    server.use(
      ...fakeDocumentsApi([
        makeDocument({ id: 'a', name: 'faq.txt', status: 'PROCESSING' }),
        makeDocument({ id: 'b', name: 'prices.pdf', status: 'READY' }),
      ]).handlers,
    );
    const { setCanContinue } = renderStep();

    const list = await screen.findByRole('list', { name: 'Uploaded documents' });
    expect(list).toHaveTextContent('faq.txtProcessing');
    expect(list).toHaveTextContent('prices.pdfReady');
    expect(setCanContinue).toHaveBeenLastCalledWith(true);
  });

  it('continues when the form is submitted (the shell Continue button)', async () => {
    server.use(...fakeDocumentsApi([makeDocument()]).handlers);
    const { onContinue } = renderStep();
    await screen.findByRole('list', { name: 'Uploaded documents' });

    const form = document.getElementById('step-form') as HTMLFormElement;
    form.requestSubmit();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('renders in Arabic', async () => {
    server.use(...fakeDocumentsApi([makeDocument({ name: 'faq.txt' })]).handlers);
    renderStep('ar');
    expect(await screen.findByRole('list', { name: 'المستندات المرفوعة' })).toHaveTextContent(
      'جاهز',
    );
    expect(screen.getByRole('button', { name: 'تخطَّ الآن' })).toBeInTheDocument();
  });
});
