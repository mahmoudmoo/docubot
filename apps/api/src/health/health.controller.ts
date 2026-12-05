import { Controller, Get } from '@nestjs/common';

import type { HealthResponse, ReadinessResponse } from '@docubot/shared';

import { Public } from '../auth/decorators/public.decorator';
import { HealthService } from './health.service';

/** Public, unauthenticated health endpoints. They expose no internal state. */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness and the deployed build (`version`). */
  @Get()
  check(): HealthResponse {
    return this.health.check();
  }

  /** Readiness: 200 when the database answers, 503 otherwise. */
  @Get('ready')
  ready(): Promise<ReadinessResponse> {
    return this.health.ready();
  }
}
