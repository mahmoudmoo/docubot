import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiUrl, WEB_ORIGIN } from '@/test/msw/auth-handlers';
import { documentsHandlers, fakeDocumentsApi, makeDocument } from '@/test/msw/documents-handlers';
import { server } from '@/test/msw/server';

import { createApiClient } from './client';
import { fetchDocuments, reindexAllDocuments, uploadDocument } from './documents';

describe('documents API', () => {
  it('re-indexes every ready document and validates the answer', async () => {
    const fake = fakeDocumentsApi([
      makeDocument({ id: 'a' }),
      makeDocument({ id: 'b', status: 'FAILED' }),
    ]);
    server.use(...fake.handlers);

    const queued = await reindexAllDocuments(createApiClient({ origin: WEB_ORIGIN }));

    expect(queued).toEqual([expect.objectContaining({ id: 'a', status: 'PROCESSING' })]);
    expect(fake.reindexAllCalls).toBe(1);
  });

  it('lists documents and validates the body', async () => {
    const fake = fakeDocumentsApi([makeDocument()]);
    server.use(...fake.handlers);
    await expect(fetchDocuments(createApiClient({ origin: WEB_ORIGIN }))).resolves.toEqual([
      makeDocument(),
    ]);
  });

  it('uploads one file in the "files" field and reports progress', async () => {
    const fake = fakeDocumentsApi();
    server.use(...fake.handlers);
    const onProgress = vi.fn();

    const created = await uploadDocument(
      createApiClient({ origin: WEB_ORIGIN }),
      new File(['hello'], 'faq.txt', { type: 'text/plain' }),
      onProgress,
    );

    expect(fake.uploads).toEqual([expect.objectContaining({ size: 5 })]);
    expect(created).toEqual([expect.objectContaining({ status: 'PROCESSING' })]);
    for (const [fraction] of onProgress.mock.calls as [number][]) {
      expect(fraction).toBeGreaterThan(0);
      expect(fraction).toBeLessThanOrEqual(1);
    }
  });

  it('throws the API error code of a rejected upload', async () => {
    server.use(documentsHandlers.uploadError(415, 'UNSUPPORTED_FILE_TYPE'));
    await expect(
      uploadDocument(createApiClient(), new File(['x'], 'a.pdf', { type: 'application/pdf' })),
    ).rejects.toMatchObject({ status: 415, code: 'UNSUPPORTED_FILE_TYPE' });
  });

  it('keeps the status when the error body is not JSON (platform 413)', async () => {
    server.use(
      http.post(
        apiUrl('/documents'),
        () => new HttpResponse('Request Entity Too Large', { status: 413 }),
      ),
    );
    await expect(
      uploadDocument(createApiClient(), new File(['x'], 'a.txt', { type: 'text/plain' })),
    ).rejects.toMatchObject({ status: 413, code: 'UNKNOWN' });
  });

  it('refreshes the session once on 401 and retries the upload', async () => {
    let attempts = 0;
    server.use(
      http.post(apiUrl('/documents'), () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json(
              { error: { code: 'UNAUTHORIZED', message: 'x', requestId: 'r' } },
              { status: 401 },
            )
          : HttpResponse.json([makeDocument({ status: 'PROCESSING' })], { status: 201 });
      }),
      http.post(apiUrl('/auth/refresh'), () => new HttpResponse(null, { status: 200 })),
    );
    await expect(
      uploadDocument(createApiClient(), new File(['x'], 'a.txt', { type: 'text/plain' })),
    ).resolves.toHaveLength(1);
    expect(attempts).toBe(2);
  });

  it('reports an expired session when the refresh fails', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.post(apiUrl('/documents'), () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHORIZED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
      http.post(apiUrl('/auth/refresh'), () => new HttpResponse(null, { status: 401 })),
    );
    await expect(
      uploadDocument(
        createApiClient({ onSessionExpired }),
        new File(['x'], 'a.txt', { type: 'text/plain' }),
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('turns a network failure into status 0', async () => {
    server.use(http.post(apiUrl('/documents'), () => HttpResponse.error()));
    await expect(
      uploadDocument(createApiClient(), new File(['x'], 'a.txt', { type: 'text/plain' })),
    ).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
