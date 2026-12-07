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
   * `POST /auth/login`. On success the API sets the session cookies on this
   * request context, from where the `authenticatedPage` fixture copies them into the browser.
   */
  login(credentials: { email: string; password: string }): Promise<APIResponse> {
    return this.request.post('/auth/login', { data: credentials });
  }

  /** `POST /auth/signup`: a brand-new owner and workspace; sets the session cookies like login. */
  signup(account: { name: string; email: string; password: string }): Promise<APIResponse> {
    return this.request.post('/auth/signup', { data: account });
  }

  /** `POST /documents/text`: an FAQ (`question` + `answer`) or a titled free text (`title` + `text`). */
  createTextDocument(
    entry: { question: string; answer: string } | { title: string; text: string },
  ): Promise<APIResponse> {
    return this.request.post('/documents/text', { data: entry });
  }

  /** `GET /documents`: also kicks ingestion while documents are still processing. */
  listDocuments(): Promise<APIResponse> {
    return this.request.get('/documents');
  }

  /** `PATCH /workspace`: company name and answer behaviour. */
  updateWorkspace(changes: Record<string, unknown>): Promise<APIResponse> {
    return this.request.patch('/workspace', { data: changes });
  }

  /** `GET /bot`: the workspace bot, including its public widget key. */
  getBot(): Promise<APIResponse> {
    return this.request.get('/bot');
  }

  /** `PATCH /bot`: change bot settings (name, suggested questions, allowed domains, …). */
  updateBot(changes: Record<string, unknown>): Promise<APIResponse> {
    return this.request.patch('/bot', { data: changes });
  }
}
