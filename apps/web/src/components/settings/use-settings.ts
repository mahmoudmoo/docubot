'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchMe } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import { fetchWorkspace, updateWorkspace } from '@/lib/api/workspace';
import type { AuthUser, UpdateWorkspaceInput, Workspace } from '@docubot/shared';

export const SETTINGS_QUERY_KEY = ['settings'] as const;

export interface SettingsData {
  workspace: Workspace;
  user: AuthUser;
}

/** The workspace and the signed-in user, loaded together for the Settings page. */
export function useSettings() {
  const api = useApiClient();
  return useQuery<SettingsData>({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: async () => {
      const [workspace, session] = await Promise.all([fetchWorkspace(api), fetchMe(api)]);
      return { workspace, user: session.user };
    },
  });
}

/** Saves workspace changes and keeps the cached workspace in step with the server's answer. */
export function useUpdateWorkspace() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useMutation<Workspace, Error, UpdateWorkspaceInput>({
    mutationFn: (input) => updateWorkspace(api, input),
    onSuccess: (workspace) => {
      queryClient.setQueryData<SettingsData>(SETTINGS_QUERY_KEY, (current) =>
        current ? { ...current, workspace } : current,
      );
    },
  });
}
