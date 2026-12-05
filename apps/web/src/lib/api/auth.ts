import {
  type AuthSession,
  AuthSessionSchema,
  type LoginInput,
  type SignupInput,
} from '@docubot/shared';

import type { ApiClient } from './client';

/** Validates a session body so a contract drift fails here, not deep in the UI. */
async function session(promise: Promise<unknown>): Promise<AuthSession> {
  return AuthSessionSchema.parse(await promise);
}

export function signup(api: ApiClient, input: SignupInput): Promise<AuthSession> {
  return session(api.request('/auth/signup', { method: 'POST', body: JSON.stringify(input) }));
}

export function login(api: ApiClient, input: LoginInput): Promise<AuthSession> {
  return session(api.request('/auth/login', { method: 'POST', body: JSON.stringify(input) }));
}

export function fetchMe(api: ApiClient): Promise<AuthSession> {
  return session(api.request('/auth/me'));
}

export async function logout(api: ApiClient): Promise<void> {
  await api.request('/auth/logout', { method: 'POST' });
}

/** Where a user lands after authenticating: the wizard until onboarding is finished. */
export function homePathFor(current: AuthSession): '/dashboard' | '/onboarding' {
  return current.workspace.onboardingCompletedAt === null ? '/onboarding' : '/dashboard';
}
