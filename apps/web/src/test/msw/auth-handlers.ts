import { http, HttpResponse } from 'msw';

import type { AuthSession } from '@docubot/shared';

/** jsdom's default origin; the API client calls `<origin>/api/*`. */
export const WEB_ORIGIN = 'http://localhost:3000';
export const apiUrl = (path: string) => `${WEB_ORIGIN}/api${path}`;

export const newSession: AuthSession = {
  user: { id: 'u1', email: 'mona@clinic.example', name: 'Mona Adel' },
  workspace: { id: 'w1', name: null, onboardingStep: 1, onboardingCompletedAt: null },
};

export const onboardedSession: AuthSession = {
  ...newSession,
  workspace: {
    ...newSession.workspace,
    onboardingStep: 4,
    onboardingCompletedAt: '2026-12-01T10:00:00.000Z',
  },
};

export function apiError(status: number, code: string, message = 'error') {
  return HttpResponse.json({ error: { code, message, requestId: 'req-1' } }, { status });
}

export const authHandlers = {
  loginOk: (session: AuthSession = onboardedSession) =>
    http.post(apiUrl('/auth/login'), () => HttpResponse.json(session)),
  meOk: (session: AuthSession = newSession) =>
    http.get(apiUrl('/auth/me'), () => HttpResponse.json(session)),
  logoutOk: () => http.post(apiUrl('/auth/logout'), () => new HttpResponse(null, { status: 204 })),
};
