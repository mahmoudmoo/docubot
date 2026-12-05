import { http, HttpResponse } from 'msw';

import { WORKSPACE_NAME_MIN_LENGTH, type Workspace } from '@docubot/shared';

import { apiUrl, newSession } from './auth-handlers';

export const freshWorkspace: Workspace = {
  id: 'w1',
  name: null,
  website: null,
  defaultLanguage: 'AUTO',
  fallbackMode: 'ASK_EMAIL',
  onboardingStep: 1,
  onboardingCompletedAt: null,
};

export interface FakeWorkspaceApi {
  handlers: ReturnType<typeof http.get>[];
  /** Current server-side state. */
  state: Workspace;
  /** Bodies received by `PATCH /workspace` and `PATCH /workspace/onboarding`, in order. */
  details: unknown[];
  progress: unknown[];
}

/**
 * A tiny in-memory stand-in for the workspace endpoints, so component tests exercise the real
 * request sequence (save details, then move the step) against state that persists across calls.
 */
export function fakeWorkspaceApi(initial: Workspace = freshWorkspace): FakeWorkspaceApi {
  const api: FakeWorkspaceApi = { handlers: [], state: { ...initial }, details: [], progress: [] };
  api.handlers = [
    http.get(apiUrl('/auth/me'), () =>
      HttpResponse.json({
        ...newSession,
        workspace: {
          id: api.state.id,
          name: api.state.name,
          onboardingStep: api.state.onboardingStep,
          onboardingCompletedAt: api.state.onboardingCompletedAt,
        },
      }),
    ),
    http.get(apiUrl('/workspace'), () => HttpResponse.json(api.state)),
    http.patch(apiUrl('/workspace'), async ({ request }) => {
      const body = (await request.json()) as Partial<Workspace>;
      api.details.push(body);
      if (typeof body.name === 'string' && body.name.length < WORKSPACE_NAME_MIN_LENGTH) {
        return HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'bad', requestId: 'r1' } },
          { status: 400 },
        );
      }
      api.state = { ...api.state, ...body };
      return HttpResponse.json(api.state);
    }),
    http.patch(apiUrl('/workspace/onboarding'), async ({ request }) => {
      const body = (await request.json()) as { step?: number; completed?: true };
      api.progress.push(body);
      api.state = {
        ...api.state,
        ...(body.step === undefined ? {} : { onboardingStep: body.step }),
        ...(body.completed ? { onboardingCompletedAt: '2026-12-05T10:00:00.000Z' } : {}),
      };
      return HttpResponse.json(api.state);
    }),
  ] as FakeWorkspaceApi['handlers'];
  return api;
}
