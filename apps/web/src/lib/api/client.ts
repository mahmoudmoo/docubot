import { ApiErrorSchema } from '@docubot/shared';

/**
 * Path under which the web app proxies the API (see `rewrites` in next.config.ts). Going through
 * our own origin keeps the session cookies first-party, so `SameSite=Lax` cookies work although
 * the API is deployed on another site.
 */
export const API_PREFIX = '/api';

/** A non-2xx API response, carrying the stable `code` clients branch on. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface ApiClientOptions {
  /** Origin the browser is on; the API is reached at `<origin>/api`. */
  origin?: string;
  /** Called once when the session cannot be refreshed (e.g. redirect to the login page). */
  onSessionExpired?: () => void;
}

/** Endpoints that must never trigger a refresh-and-retry (they *are* the session endpoints). */
const NO_REFRESH = new Set(['/auth/login', '/auth/signup', '/auth/refresh', '/auth/logout']);

async function toError(response: Response): Promise<ApiRequestError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = ApiErrorSchema.safeParse(body);
  return parsed.success
    ? new ApiRequestError(response.status, parsed.data.error.code, parsed.data.error.message)
    : new ApiRequestError(response.status, 'UNKNOWN', `HTTP ${response.status}`);
}

/**
 * `fetch` wrapper for the dashboard. Sends cookies, speaks JSON, and transparently renews an
 * expired access token: on a 401 it calls `POST /auth/refresh` once and retries the request.
 *
 * The refresh is single-flight: when several requests fail at the same time they all wait for
 * one refresh. Firing parallel refreshes would present the same refresh token twice, which the
 * API treats as token theft and answers by revoking every session.
 */
export function createApiClient(options: ApiClientOptions = {}) {
  let refreshing: Promise<boolean> | null = null;

  const url = (path: string) =>
    new URL(`${API_PREFIX}${path}`, options.origin ?? window.location.origin).toString();

  const send = (path: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (init.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(url(path), { ...init, headers, credentials: 'include' });
  };

  function refreshOnce(): Promise<boolean> {
    refreshing ??= send('/auth/refresh', { method: 'POST' })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  }

  /**
   * Performs a request and returns the parsed JSON body (`undefined` for 204).
   *
   * @throws ApiRequestError for any non-2xx answer after the optional refresh-and-retry.
   */
  async function request<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    let response = await send(path, init);
    if (response.status === 401 && !NO_REFRESH.has(path)) {
      if (await refreshOnce()) {
        response = await send(path, init);
      } else {
        options.onSessionExpired?.();
      }
    }
    if (!response.ok) {
      throw await toError(response);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;
