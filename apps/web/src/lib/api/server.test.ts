import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onboardedSession } from '@/test/msw/auth-handlers';

import { fetchServerSession } from './server';

const cookieGet = vi.fn();
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: cookieGet }) }));

const fetchMock = vi.fn();

describe('fetchServerSession', () => {
  beforeEach(() => {
    cookieGet.mockReturnValue({ value: 'jwt' });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('is unauthorized without calling the API when there is no access cookie', async () => {
    cookieGet.mockReturnValue(undefined);

    await expect(fetchServerSession()).resolves.toEqual({ status: 'unauthorized' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards only the access cookie and returns the validated session', async () => {
    fetchMock.mockResolvedValue(Response.json(onboardedSession));

    await expect(fetchServerSession()).resolves.toEqual({
      status: 'ok',
      session: onboardedSession,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/auth/me');
    expect(init.headers).toMatchObject({ Cookie: 'access_token=jwt' });
    expect(init.cache).toBe('no-store');
  });

  it.each([
    ['a 401', () => Promise.resolve(new Response(null, { status: 401 })), 'unauthorized'],
    ['a 500', () => Promise.resolve(new Response(null, { status: 500 })), 'error'],
    ['a malformed body', () => Promise.resolve(Response.json({ nope: true })), 'error'],
    ['a network failure', () => Promise.reject(new Error('down')), 'error'],
  ])('maps %s to %s', async (_name, respond, status) => {
    fetchMock.mockImplementation(respond);

    await expect(fetchServerSession()).resolves.toEqual({ status });
  });
});
