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

function errorFromBody(status: number, body: unknown): ApiRequestError {
  const parsed = ApiErrorSchema.safeParse(body);
  return parsed.success
    ? new ApiRequestError(status, parsed.data.error.code, parsed.data.error.message)
    : new ApiRequestError(status, 'UNKNOWN', `HTTP ${status}`);
}

async function toError(response: Response): Promise<ApiRequestError> {
  return errorFromBody(response.status, await response.json().catch(() => null));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Called with the uploaded fraction of the request body, from 0 to 1. */
export type UploadProgressListener = (fraction: number) => void;

interface RawResponse {
  status: number;
  body: unknown;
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

  /**
   * `fetch` cannot report upload progress, so uploads use XMLHttpRequest. Same origin, so the
   * session cookies ride along exactly as with `send`.
   */
  const sendForm = (path: string, form: FormData, onProgress?: UploadProgressListener) =>
    new Promise<RawResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url(path));
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress?.(event.loaded / event.total);
        }
      });
      xhr.addEventListener('load', () => {
        resolve({ status: xhr.status, body: parseJson(xhr.responseText) });
      });
      xhr.addEventListener('error', () => {
        reject(new ApiRequestError(0, 'NETWORK_ERROR', 'Network error'));
      });
      xhr.send(form);
    });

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

  /**
   * Posts `multipart/form-data` and returns the parsed JSON body, reporting upload progress.
   * Refreshes and retries on 401 like `request`.
   *
   * @throws ApiRequestError for any non-2xx answer (status 0 when the network failed).
   */
  async function upload<T = unknown>(
    path: string,
    form: FormData,
    onProgress?: UploadProgressListener,
  ): Promise<T> {
    let response = await sendForm(path, form, onProgress);
    if (response.status === 401) {
      if (await refreshOnce()) {
        response = await sendForm(path, form, onProgress);
      } else {
        options.onSessionExpired?.();
      }
    }
    if (response.status < 200 || response.status >= 300) {
      throw errorFromBody(response.status, response.body);
    }
    return response.body as T;
  }

  /**
   * Starts a streaming request (Server-Sent Events) and returns the open response, whose body
   * the caller reads incrementally. Refreshes and retries on 401 like `request`; the request
   * body must therefore be replayable (a string, not a stream).
   *
   * @throws ApiRequestError for a non-2xx answer (errors before the stream starts are JSON).
   */
  async function stream(path: string, init: RequestInit = {}): Promise<Response> {
    const sendStream = () => {
      const headers = new Headers(init.headers);
      headers.set('Accept', 'text/event-stream');
      if (init.body !== undefined) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url(path), { ...init, headers, credentials: 'include' });
    };
    let response = await sendStream();
    if (response.status === 401) {
      if (await refreshOnce()) {
        response = await sendStream();
      } else {
        options.onSessionExpired?.();
      }
    }
    if (!response.ok) {
      throw await toError(response);
    }
    return response;
  }

  return { request, upload, stream };
}

export type ApiClient = ReturnType<typeof createApiClient>;
