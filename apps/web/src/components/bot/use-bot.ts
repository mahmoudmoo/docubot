'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchBot, updateBot } from '@/lib/api/bot';
import { useApiClient } from '@/lib/api/use-api-client';
import type { Bot, UpdateBotInput } from '@docubot/shared';

export const BOT_QUERY_KEY = ['bot'] as const;

/** The workspace's bot settings. */
export function useBot() {
  const api = useApiClient();
  return useQuery({ queryKey: BOT_QUERY_KEY, queryFn: () => fetchBot(api) });
}

/** Saves a settings patch and keeps the cached bot in step with the server's answer. */
export function useUpdateBot() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useMutation<Bot, Error, UpdateBotInput>({
    mutationFn: (input) => updateBot(api, input),
    onSuccess: (bot) => {
      queryClient.setQueryData(BOT_QUERY_KEY, bot);
    },
  });
}
