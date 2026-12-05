import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * Thin typed wrapper over Playwright's request context for talking to the API directly:
 * arranging data and logging in without clicking through the UI keeps specs fast and
 * focused on the journey under test.
 */
export class ApiClient {
  constructor(readonly request: APIRequestContext) {}

  /** `GET /health`. */
  health(): Promise<APIResponse> {
    return this.request.get('/health');
  }

  /**
   * `POST /auth/login` (added by DOC-7). On success the API sets the session cookies on this
   * request context, from where the `authenticatedPage` fixture copies them into the browser.
   */
  login(credentials: { email: string; password: string }): Promise<APIResponse> {
    return this.request.post('/auth/login', { data: credentials });
  }
}
