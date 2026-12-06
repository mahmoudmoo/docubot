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
  /** Bodies received by `POST /documents/text`, in order. */
  texts: unknown[];
  /** Ids received by `DELETE /documents/:id` and `POST /documents/:id/reindex`. */
  deleted: string[];
  reindexed: string[];
  /** Number of `POST /documents/reindex` (all ready sources) calls answered. */
  reindexAllCalls: number;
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
    texts: [],
    deleted: [],
    reindexed: [],
    reindexAllCalls: 0,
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
    http.post(apiUrl('/documents/text'), async ({ request }) => {
      const body = (await request.json()) as { question?: string; title?: string };
      api.texts.push(body);
      const created = makeDocument({
        id: `text-${api.texts.length}`,
        name: body.question ? `FAQ: ${body.question}` : (body.title ?? 'text'),
        type: 'TEXT',
        status: 'PROCESSING',
        chunkCount: 0,
      });
      api.documents = [created, ...api.documents];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.delete(apiUrl('/documents/:id'), ({ params }) => {
      api.deleted.push(String(params.id));
      api.documents = api.documents.filter(({ id }) => id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(apiUrl('/documents/reindex'), () => {
      api.reindexAllCalls += 1;
      const queued = api.documents
        .filter(({ status }) => status === 'READY')
        .map((doc) => ({ ...doc, status: 'PROCESSING' as const, error: null }));
      api.documents = api.documents.map((doc) => queued.find(({ id }) => id === doc.id) ?? doc);
      return HttpResponse.json(queued, { status: 202 });
    }),
    http.post(apiUrl('/documents/:id/reindex'), ({ params }) => {
      api.reindexed.push(String(params.id));
      const found = api.documents.find(({ id }) => id === params.id);
      const updated = { ...(found ?? makeDocument()), status: 'PROCESSING' as const, error: null };
      api.documents = api.documents.map((doc) => (doc.id === updated.id ? updated : doc));
      return HttpResponse.json(updated, { status: 202 });
    }),
  ];
  return api;
}

export const documentsHandlers = {
  listError: () => http.get(apiUrl('/documents'), () => apiError(500, 'INTERNAL_ERROR')),
  textError: (status: number, code: string) =>
    http.post(apiUrl('/documents/text'), () => apiError(status, code)),
  deleteError: (status = 500, code = 'INTERNAL_ERROR') =>
    http.delete(apiUrl('/documents/:id'), () => apiError(status, code)),
  reindexError: (status = 409, code = 'CONFLICT') =>
    http.post(apiUrl('/documents/:id/reindex'), () => apiError(status, code)),
  reindexAllError: (status = 500, code = 'INTERNAL_ERROR') =>
    http.post(apiUrl('/documents/reindex'), () => apiError(status, code)),
  uploadError: (status: number, code: string) =>
    http.post(apiUrl('/documents'), () => apiError(status, code)),
};
