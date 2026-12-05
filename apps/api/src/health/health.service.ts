import { Injectable } from '@nestjs/common';

import { type HealthResponse, HealthResponseSchema } from '@docubot/shared';

import { version as packageVersion } from '../../package.json';
import { AppConfigService } from '../config/app-config.service';

/** Liveness information for load balancers and the deploy smoke test. */
@Injectable()
export class HealthService {
  /**
   * The deploy workflow polls `/health` until `version` equals the commit it just deployed,
   * so the deployed build reports its commit SHA (`APP_VERSION`). Local runs have no SHA and
   * report the package version instead.
   */
  private readonly version: string;

  constructor(config: AppConfigService) {
    this.version = config.get('APP_VERSION') ?? packageVersion;
  }

  /**
   * Parsed through the shared schema so the endpoint can never drift from the
   * contract clients rely on.
   */
  check(): HealthResponse {
    return HealthResponseSchema.parse({
      status: 'ok',
      version: this.version,
      uptime: process.uptime(),
    });
  }
}
