import { z } from 'zod';

/**
 * Body of `GET /health`. Shared so the API response and any client parsing it
 * can never drift apart.
 */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  /** Build identifier: the deployed commit SHA, or the package version when run locally. */
  version: z.string().min(1),
  /** Process uptime in seconds. */
  uptime: z.number().nonnegative(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Body of `GET /health/ready` when the API can reach its database. When it cannot, the endpoint
 * answers 503 with the standard error envelope instead.
 */
export const ReadinessResponseSchema = z.object({
  status: z.literal('ok'),
  database: z.literal('ok'),
});

export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
