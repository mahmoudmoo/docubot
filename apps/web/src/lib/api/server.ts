import { cookies } from 'next/headers';

import { ACCESS_TOKEN_COOKIE, type AuthSession, AuthSessionSchema } from '@docubot/shared';

/** Same default as `rewrites` in next.config.ts: the API origin, read at build/runtime. */
const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

export type ServerSession =
  { status: 'ok'; session: AuthSession } | { status: 'unauthorized' } | { status: 'error' };

/**
 * Resolves the session on the server by calling `GET /auth/me` with the browser's access
 * cookie. Used by the protected layout so nothing private is rendered before the API has
 * confirmed who the user is (the middleware alone only checks that a cookie exists).
 *
 * Only the access cookie is forwarded: the API needs nothing else and the refresh cookie is
 * scoped to the auth routes anyway. Never cached: the answer is per user.
 */
export async function fetchServerSession(): Promise<ServerSession> {
  const token = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) return { status: 'unauthorized' };

  try {
    const response = await fetch(`${API_URL}/auth/me`, {
      headers: { Accept: 'application/json', Cookie: `${ACCESS_TOKEN_COOKIE}=${token}` },
      cache: 'no-store',
    });
    if (response.status === 401) return { status: 'unauthorized' };
    if (!response.ok) return { status: 'error' };
    const parsed = AuthSessionSchema.safeParse(await response.json());
    return parsed.success ? { status: 'ok', session: parsed.data } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}
