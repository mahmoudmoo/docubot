import { Injectable } from '@nestjs/common';

import { type HealthResponse, HealthResponseSchema } from '@docubot/shared';

import { version } from '../../package.json';

/** Liveness information for load balancers and the deploy smoke test. */
@Injectable()
export class HealthService {
  /**
   * Parsed through the shared schema so the endpoint can never drift from the
   * contract clients rely on.
   */
  check(): HealthResponse {
    return HealthResponseSchema.parse({ status: 'ok', version, uptime: process.uptime() });
  }
}
