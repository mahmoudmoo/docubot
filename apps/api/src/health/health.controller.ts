import { Controller, Get } from '@nestjs/common';

import type { HealthResponse } from '@docubot/shared';

import { HealthService } from './health.service';

/** Public, unauthenticated liveness endpoint. Exposes no internal state. */
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  check(): HealthResponse {
    return this.health.check();
  }
}
