import {
  type BusinessDetailsInput,
  type OnboardingProgressInput,
  type UpdateWorkspaceInput,
  type Workspace,
  WorkspaceSchema,
} from '@docubot/shared';

import type { ApiClient } from './client';

/** Validates a workspace body so a contract drift fails here, not deep in the UI. */
async function workspace(promise: Promise<unknown>): Promise<Workspace> {
  return WorkspaceSchema.parse(await promise);
}

const patch = (body: unknown) => ({ method: 'PATCH', body: JSON.stringify(body) });

export function fetchWorkspace(api: ApiClient): Promise<Workspace> {
  return workspace(api.request('/workspace'));
}

export function updateWorkspace(
  api: ApiClient,
  input: UpdateWorkspaceInput | BusinessDetailsInput,
): Promise<Workspace> {
  return workspace(api.request('/workspace', patch(input)));
}

export function updateOnboarding(
  api: ApiClient,
  input: OnboardingProgressInput,
): Promise<Workspace> {
  return workspace(api.request('/workspace/onboarding', patch(input)));
}

/** `DELETE /workspace`: irreversible. The API clears the session cookies on success. */
export async function deleteWorkspace(api: ApiClient, confirmName: string): Promise<void> {
  await api.request('/workspace', { method: 'DELETE', body: JSON.stringify({ confirmName }) });
}
