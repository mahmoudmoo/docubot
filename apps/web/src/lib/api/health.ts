import { type HealthResponse, HealthResponseSchema } from '@docubot/shared';

/**
 * Fetches `GET /health` and validates it with the shared schema, so a contract
 * drift between API and web fails loudly here instead of rendering garbage.
 *
 * @throws Error when the API answers non-2xx or with a body that breaks the contract.
 */
export async function fetchHealth(baseUrl: string, init?: RequestInit): Promise<HealthResponse> {
  const response = await fetch(new URL('/health', baseUrl), init);
  if (!response.ok) {
    throw new Error(`Health check failed with HTTP ${response.status}`);
  }
  const result = HealthResponseSchema.safeParse(await response.json());
  if (!result.success) {
    throw new Error('Health check returned an unexpected payload');
  }
  return result.data;
}
