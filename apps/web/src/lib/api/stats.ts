import { type StatsOverview, StatsOverviewSchema, type StatsRange } from '@docubot/shared';

import type { ApiClient } from './client';

/** Dashboard overview of the caller's workspace; validated so contract drift fails here. */
export async function fetchStatsOverview(
  api: ApiClient,
  range: StatsRange,
): Promise<StatsOverview> {
  return StatsOverviewSchema.parse(await api.request(`/stats/overview?range=${range}`));
}
