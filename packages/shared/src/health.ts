import { z } from 'zod';

/**
 * Body of `GET /health`. Shared so the API response and any client parsing it
 * can never drift apart.
 */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  /** Semantic version of the running API build. */
  version: z.string().min(1),
  /** Process uptime in seconds. */
  uptime: z.number().nonnegative(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
