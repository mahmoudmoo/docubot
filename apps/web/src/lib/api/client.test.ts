import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, WEB_ORIGIN } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';

import { ApiRequestError, createApiClient } from './client';

describe('createApiClient', () => {
  it('calls <origin>/api with cookies and JSON headers and parses the body', async () => {
    let seen: Request | undefined;
    server.use(
      http.post(apiUrl('/things'), ({ request }) => {
        seen = request;
        return HttpResponse.json({ ok: true });
      }),
    );

    const api = createApiClient({ origin: WEB_ORIGIN });
    await expect(api.request('/things', { method: 'POST', body: '{}' })).resolves.toEqual({
      ok: true,
    });
    expect(seen?.headers.get('content-type')).toBe('application/json');
    expect(seen?.headers.get('accept')).toBe('application/json');
    expect(seen?.credentials).toBe('include');
  });

  it('defaults to the window origin and returns undefined for 204', async () => {
    server.use(http.delete(apiUrl('/things/1'), () => new HttpResponse(null, { status: 204 })));

    await expect(
      createApiClient().request('/things/1', { method: 'DELETE' }),
    ).resolves.toBeUndefined();
  });

  it('throws ApiRequestError with the API error code', async () => {
    server.use(http.get(apiUrl('/things'), () => apiError(404, 'NOT_FOUND', 'Not found')));

    const error = await createApiClient()
      .request('/things')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Not found' });
  });

  it('copes with an error body that is not the API envelope', async () => {
    server.use(http.get(apiUrl('/things'), () => new HttpResponse('<html>', { status: 502 })));

    await expect(createApiClient().request('/things')).rejects.toMatchObject({
      status: 502,
      code: 'UNKNOWN',
    });
  });

  it('refreshes once on 401 and retries the request', async () => {
    let calls = 0;
    const refresh = vi.fn(() => new HttpResponse(null, { status: 200 }));
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        calls += 1;
        return calls === 1 ? apiError(401, 'UNAUTHORIZED') : HttpResponse.json({ me: true });
      }),
      http.post(apiUrl('/auth/refresh'), refresh),
    );

    await expect(createApiClient().request('/auth/me')).resolves.toEqual({ me: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
  });

  it('shares one refresh between concurrent 401s (single flight)', async () => {
    let refreshed = false;
    const refresh = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      refreshed = true;
      return new HttpResponse(null, { status: 200 });
    });
    server.use(
      http.get(apiUrl('/a'), () =>
        refreshed ? HttpResponse.json('a') : apiError(401, 'UNAUTHORIZED'),
      ),
      http.get(apiUrl('/b'), () =>
        refreshed ? HttpResponse.json('b') : apiError(401, 'UNAUTHORIZED'),
      ),
      http.post(apiUrl('/auth/refresh'), refresh),
    );

    const api = createApiClient();
    await expect(Promise.all([api.request('/a'), api.request('/b')])).resolves.toEqual(['a', 'b']);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reports an expired session when the refresh fails and does not retry', async () => {
    const onSessionExpired = vi.fn();
    let calls = 0;
    server.use(
      http.get(apiUrl('/auth/me'), () => {
        calls += 1;
        return apiError(401, 'UNAUTHORIZED');
      }),
      http.post(apiUrl('/auth/refresh'), () => apiError(401, 'UNAUTHORIZED')),
    );

    await expect(createApiClient({ onSessionExpired }).request('/auth/me')).rejects.toMatchObject({
      status: 401,
    });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(calls).toBe(1);
  });

  it('treats a network failure during refresh as an expired session', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.get(apiUrl('/auth/me'), () => apiError(401, 'UNAUTHORIZED')),
      http.post(apiUrl('/auth/refresh'), () => HttpResponse.error()),
    );

    await expect(createApiClient({ onSessionExpired }).request('/auth/me')).rejects.toBeInstanceOf(
      ApiRequestError,
    );
    expect(onSessionExpired).toHaveBeenCalled();
  });

  it.each(['/auth/login', '/auth/signup'])('never refreshes for %s', async (path) => {
    const refresh = vi.fn(() => new HttpResponse(null, { status: 200 }));
    server.use(
      http.post(apiUrl(path), () => apiError(401, 'INVALID_CREDENTIALS')),
      http.post(apiUrl('/auth/refresh'), refresh),
    );

    await expect(
      createApiClient().request(path, { method: 'POST', body: '{}' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
