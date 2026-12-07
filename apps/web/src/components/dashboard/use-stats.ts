'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchStatsOverview } from '@/lib/api/stats';
import { useApiClient } from '@/lib/api/use-api-client';
import type { StatsRange } from '@docubot/shared';

export const STATS_QUERY_KEY = ['stats'] as const;

/**
 * The overview for one range. The API already lets the browser cache it for a minute, so the
 * query does not refetch on its own sooner (a toggle back to a range shows it instantly).
 */
export function useStatsOverview(range: StatsRange) {
  const api = useApiClient();
  return useQuery({
    queryKey: [...STATS_QUERY_KEY, 'overview', range],
    queryFn: () => fetchStatsOverview(api, range),
    staleTime: 60_000,
  });
}
