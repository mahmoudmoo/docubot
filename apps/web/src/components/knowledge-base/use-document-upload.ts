'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useCallback, useState } from 'react';

import { ApiRequestError } from '@/lib/api/client';
import { uploadDocument } from '@/lib/api/documents';
import { useApiClient } from '@/lib/api/use-api-client';
import {
  type Document,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENTS_PER_WORKSPACE,
  uploadSpecFromName,
} from '@docubot/shared';

import { DOCUMENTS_QUERY_KEY } from './use-documents';

export const MAX_DOCUMENT_MB = MAX_DOCUMENT_BYTES / 1024 / 1024;

type UploadErrorCode = 'UNSUPPORTED_FILE_TYPE' | 'FILE_TOO_LARGE' | 'DOCUMENT_LIMIT_REACHED';

/**
 * The same checks the API makes on the name and size, so obvious mistakes are reported at once
 * without uploading anything. The API still decides (it also checks the file's bytes).
 */
export function validateFile(file: File): UploadErrorCode | null {
  if (uploadSpecFromName(file.name) === null) {
    return 'UNSUPPORTED_FILE_TYPE';
  }
  return file.size > MAX_DOCUMENT_BYTES ? 'FILE_TOO_LARGE' : null;
}

/** Maps an upload failure to a known code; a platform 413 has no API body but means the same. */
function errorCodeOf(error: unknown): UploadErrorCode | null {
  if (!(error instanceof ApiRequestError)) {
    return null;
  }
  if (error.status === 413) {
    return 'FILE_TOO_LARGE';
  }
  return error.code === 'UNSUPPORTED_FILE_TYPE' || error.code === 'DOCUMENT_LIMIT_REACHED'
    ? error.code
    : null;
}

const FIRST_STRONG_ISOLATE = String.fromCodePoint(0x2068);
const POP_DIRECTIONAL_ISOLATE = String.fromCodePoint(0x2069);

/**
 * Wraps a file name in Unicode directional isolates. Without them a Latin name such as
 * `09-report.png` inside an Arabic sentence is reordered by the bidi algorithm and reads as
 * `report.png-09`.
 */
export function isolateDirection(text: string): string {
  return `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;
}

export interface UploadItem {
  key: string;
  name: string;
  /** Uploaded fraction, 0 to 1. */
  progress: number;
  state: 'uploading' | 'error';
  /** Translated reason, for `state: 'error'`. */
  error?: string;
}

export interface DocumentUpload {
  /** Files being uploaded, and files that failed (until the next selection). */
  items: UploadItem[];
  addFiles: (files: readonly File[]) => Promise<void>;
  openPicker: () => void;
  /** Callback ref for the hidden file input that `openPicker` clicks. */
  registerInput: (input: HTMLInputElement | null) => void;
  onInputChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

let sequence = 0;

/**
 * Upload state shared by the drop zone, the hidden file input and any "Upload files" button.
 * Files go one per request (stays under the hosting platform's request-size cap, and gives each
 * file its own progress and error). A finished file leaves the list and appears in the documents
 * query, which then polls until it is processed.
 */
export function useDocumentUpload(): DocumentUpload {
  const t = useTranslations('kb.uploader.errors');
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [input, registerInput] = useState<HTMLInputElement | null>(null);
  const [items, setItems] = useState<UploadItem[]>([]);

  const describe = useCallback(
    (code: UploadErrorCode | null, fileName: string) => {
      const name = isolateDirection(fileName);
      return code === null
        ? t('generic', { name })
        : t(code, { name, maxMb: MAX_DOCUMENT_MB, max: MAX_DOCUMENTS_PER_WORKSPACE });
    },
    [t],
  );

  const addFiles = useCallback(
    async (files: readonly File[]) => {
      const batch = files.map((file) => ({
        file,
        key: `upload-${++sequence}`,
        invalid: validateFile(file),
      }));
      const patch = (key: string, change: Partial<UploadItem>) => {
        setItems((current) =>
          current.map((item) => (item.key === key ? { ...item, ...change } : item)),
        );
      };

      setItems((current) => [
        ...current.filter((item) => item.state === 'uploading'),
        ...batch.map(({ file, key, invalid }) => ({
          key,
          name: file.name,
          progress: 0,
          state: invalid ? ('error' as const) : ('uploading' as const),
          ...(invalid ? { error: describe(invalid, file.name) } : {}),
        })),
      ]);

      for (const { file, key, invalid } of batch) {
        if (invalid) {
          continue;
        }
        try {
          const created = await uploadDocument(api, file, (progress) => {
            patch(key, { progress });
          });
          setItems((current) => current.filter((item) => item.key !== key));
          queryClient.setQueryData<Document[]>(DOCUMENTS_QUERY_KEY, (current) => [
            ...created,
            ...(current ?? []),
          ]);
          void queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });
        } catch (error) {
          patch(key, { state: 'error', error: describe(errorCodeOf(error), file.name) });
        }
      }
    },
    [api, describe, queryClient],
  );

  const openPicker = useCallback(() => {
    input?.click();
  }, [input]);

  const onInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      // Allows picking the same file again after a failure.
      event.target.value = '';
      void addFiles(files);
    },
    [addFiles],
  );

  return { items, addFiles, openPicker, registerInput, onInputChange };
}
