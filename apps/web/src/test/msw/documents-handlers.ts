import { http, HttpResponse } from 'msw';

import type { Document } from '@docubot/shared';

import { apiError, apiUrl } from './auth-handlers';

export function makeDocument(overrides: Partial<Document> = {}): Document {
  return {
    id: 'd1',
    name: 'faq.txt',
    type: 'TXT',
    status: 'READY',
    sizeBytes: 120,
    chunkCount: 31,
    error: null,
    createdAt: '2026-12-04T10:00:00.000Z',
    ...overrides,
  };
}

export interface FakeDocumentsApi {
  handlers: ReturnType<typeof http.get>[];
  /** Current server-side documents, newest first. */
  documents: Document[];
  /** Number of `GET /documents` calls answered. */
  listCalls: number;
  /** Files received by `POST /documents`, in order (jsdom's XHR drops file names: they read "blob"). */
  uploads: { name: string; size: number }[];
}

/**
 * In-memory stand-in for `GET/POST /documents`: uploads become PROCESSING documents that later
 * list calls return, like the real API.
 */
export function fakeDocumentsApi(initial: Document[] = []): FakeDocumentsApi {
  const api: FakeDocumentsApi = {
    handlers: [],
    documents: [...initial],
    listCalls: 0,
    uploads: [],
  };
  api.handlers = [
    http.get(apiUrl('/documents'), () => {
      api.listCalls += 1;
      return HttpResponse.json(api.documents);
    }),
    http.post(apiUrl('/documents'), async ({ request }) => {
      const form = await request.formData();
      // `instanceof File` is unreliable across the jsdom and Node realms.
      const files = form.getAll('files').filter((value) => typeof value !== 'string');
      const created = files.map((file, index) =>
        makeDocument({
          id: `new-${api.uploads.length + index + 1}`,
          name: file.name,
          type: file.name.endsWith('.pdf') ? 'PDF' : 'TXT',
          status: 'PROCESSING',
          chunkCount: 0,
          sizeBytes: file.size,
        }),
      );
      api.uploads.push(...files.map(({ name, size }) => ({ name, size })));
      api.documents = [...created, ...api.documents];
      return HttpResponse.json(created, { status: 201 });
    }),
  ];
  return api;
}

export const documentsHandlers = {
  listError: () => http.get(apiUrl('/documents'), () => apiError(500, 'INTERNAL_ERROR')),
  uploadError: (status: number, code: string) =>
    http.post(apiUrl('/documents'), () => apiError(status, code)),
};
