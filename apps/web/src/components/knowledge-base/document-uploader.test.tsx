import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';
import { uploadDocument } from '@/lib/api/documents';
import type * as DocumentsApi from '@/lib/api/documents';
import { makeDocument } from '@/test/msw/documents-handlers';
import { renderWithIntl } from '@/test/render';
import { MAX_DOCUMENT_BYTES } from '@docubot/shared';

import { DocumentUploader } from './document-uploader';
import { isolateDirection, useDocumentUpload, validateFile } from './use-document-upload';
import { DOCUMENTS_QUERY_KEY } from './use-documents';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/lib/api/documents', async (importOriginal) => ({
  ...(await importOriginal<typeof DocumentsApi>()),
  uploadDocument: vi.fn(),
}));
const upload = vi.mocked(uploadDocument);

function Harness({ showDropzone = true }: { showDropzone?: boolean }) {
  const state = useDocumentUpload();
  return <DocumentUploader upload={state} showDropzone={showDropzone} />;
}

const txt = (name: string, size = 10) =>
  new File(['x'.repeat(size)], name, { type: name.endsWith('.txt') ? 'text/plain' : '' });

const zone = () => screen.getByRole('button', { name: /^Drop files here or click to upload/ });
function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('file input not rendered');
  return input;
}

describe('validateFile', () => {
  it('accepts the allowed types up to the size limit', () => {
    expect(validateFile(txt('faq.txt'))).toBeNull();
    expect(validateFile(txt('Prices.PDF'))).toBeNull();
  });

  it('rejects other types and oversized files', () => {
    expect(validateFile(txt('photo.png'))).toBe('UNSUPPORTED_FILE_TYPE');
    const big = txt('big.txt');
    Object.defineProperty(big, 'size', { value: MAX_DOCUMENT_BYTES + 1 });
    expect(validateFile(big)).toBe('FILE_TOO_LARGE');
  });
});

describe('isolateDirection', () => {
  it('wraps text in first-strong / pop directional isolates', () => {
    const wrapped = isolateDirection('a.pdf');
    expect(wrapped.codePointAt(0)).toBe(0x2068);
    expect(wrapped.slice(1, -1)).toBe('a.pdf');
    expect(wrapped.codePointAt(wrapped.length - 1)).toBe(0x2069);
  });
});

describe('DocumentUploader', () => {
  beforeEach(() => {
    upload.mockReset();
  });

  it.each(['{Enter}', ' '])('opens the file picker from the keyboard (%s)', async (key) => {
    renderWithIntl(<Harness />);
    const click = vi.spyOn(fileInput(), 'click');
    zone().focus();
    await userEvent.keyboard(key);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('opens the picker on click and describes the accepted files', async () => {
    renderWithIntl(<Harness />);
    const click = vi.spyOn(fileInput(), 'click');
    await userEvent.click(zone());
    expect(click).toHaveBeenCalledTimes(1);
    expect(zone()).toHaveAccessibleName(
      'Drop files here or click to upload PDF, DOCX, TXT or MD — up to 4 MB each.',
    );
    expect(fileInput()).toHaveAttribute('accept', expect.stringContaining('.docx'));
  });

  it('uploads dropped files one by one, with progress, and adds them to the documents cache', async () => {
    let finish: (() => void) | undefined;
    upload.mockImplementation((_api, file, onProgress) => {
      onProgress?.(0.4);
      return new Promise((resolve) => {
        finish = () => {
          resolve([makeDocument({ id: file.name, name: file.name, status: 'PROCESSING' })]);
        };
      });
    });
    const { queryClient } = renderWithIntl(<Harness />);

    fireEvent.dragOver(zone());
    expect(zone()).toHaveAttribute('data-dragging', 'true');
    fireEvent.drop(zone(), { dataTransfer: { files: [txt('faq.txt')] } });

    expect(await screen.findByRole('progressbar', { name: 'faq.txt' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByText(/Uploading 40%/)).toBeInTheDocument();

    act(() => finish?.());
    await waitFor(() => {
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
    expect(queryClient.getQueryData(DOCUMENTS_QUERY_KEY)).toEqual([
      expect.objectContaining({ name: 'faq.txt', status: 'PROCESSING' }),
    ]);
  });

  it('rejects unsupported and oversized files before uploading (English)', async () => {
    renderWithIntl(<Harness />);
    const big = txt('big.txt');
    Object.defineProperty(big, 'size', { value: MAX_DOCUMENT_BYTES + 1 });

    fireEvent.change(fileInput(), {
      target: { files: [txt('logo.png'), big] },
    });

    expect(
      await screen.findByText(
        `${isolateDirection('logo.png')}: only PDF, DOCX, TXT and MD files are supported.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`${isolateDirection('big.txt')} is larger than 4 MB.`),
    ).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });

  it('shows client validation messages in Arabic', async () => {
    renderWithIntl(<Harness />, 'ar');
    // `accept` would filter the file out of userEvent.upload; fire the change directly.
    fireEvent.change(fileInput(), { target: { files: [txt('logo.png')] } });
    expect(
      await screen.findByText(
        `${isolateDirection('logo.png')}: الملفات المدعومة هي PDF وDOCX وTXT وMD فقط.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^أفلت الملفات هنا أو انقر للرفع/ }),
    ).toBeInTheDocument();
  });

  it.each([
    [
      new ApiRequestError(415, 'UNSUPPORTED_FILE_TYPE', 'x'),
      `${isolateDirection('a.txt')}: only PDF, DOCX, TXT and MD files are supported.`,
    ],
    [new ApiRequestError(413, 'UNKNOWN', 'x'), `${isolateDirection('a.txt')} is larger than 4 MB.`],
    [
      new ApiRequestError(409, 'DOCUMENT_LIMIT_REACHED', 'x'),
      `${isolateDirection('a.txt')}: you have reached the limit of 20 documents.`,
    ],
    [
      new ApiRequestError(500, 'INTERNAL_ERROR', 'x'),
      `${isolateDirection('a.txt')} could not be uploaded. Please try again.`,
    ],
    [new Error('boom'), `${isolateDirection('a.txt')} could not be uploaded. Please try again.`],
  ])('translates a failed upload (%s)', async (error, message) => {
    upload.mockRejectedValue(error);
    renderWithIntl(<Harness />);
    fireEvent.change(fileInput(), { target: { files: [txt('a.txt')] } });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('clears old errors when new files are chosen, and can hide the drop zone', async () => {
    upload.mockResolvedValue([makeDocument()]);
    renderWithIntl(<Harness showDropzone={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    fireEvent.change(fileInput(), { target: { files: [txt('logo.png')] } });
    expect(await screen.findByText(/logo.png/)).toBeInTheDocument();

    fireEvent.change(fileInput(), { target: { files: [txt('faq.txt')] } });
    await waitFor(() => {
      expect(screen.queryByText(/logo.png/)).not.toBeInTheDocument();
    });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('forgets the drag highlight when the pointer leaves', () => {
    renderWithIntl(<Harness />);
    fireEvent.dragOver(zone());
    fireEvent.dragLeave(zone());
    expect(zone()).not.toHaveAttribute('data-dragging');
  });
});
