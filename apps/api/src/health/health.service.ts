import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { type HealthResponse, HealthResponseSchema, type ReadinessResponse } from '@docubot/shared';

import { version as packageVersion } from '../../package.json';
import { AppConfigService } from '../config/app-config.service';
import { HealthRepository } from './health.repository';

/** Liveness and readiness information for the deploy smoke test and uptime monitors. */
@Injectable()
export class HealthService {
  /**
   * The deploy workflow polls `/health` until `version` equals the commit it just deployed,
   * so the deployed build reports its commit SHA (`APP_VERSION`). Local runs have no SHA and
   * report the package version instead.
   */
  private readonly version: string;
  private readonly logger = new Logger(HealthService.name);

  constructor(
    config: AppConfigService,
    private readonly repository: HealthRepository,
  ) {
    this.version = config.get('APP_VERSION') ?? packageVersion;
  }

  /**
   * Liveness only — never touches the database, so a slow or sleeping database (Neon scales to
   * zero) cannot make the process look dead. Parsed through the shared schema so the endpoint
   * can never drift from the contract clients rely on.
   */
  check(): HealthResponse {
    return HealthResponseSchema.parse({
      status: 'ok',
      version: this.version,
      uptime: process.uptime(),
    });
  }

  /**
   * Readiness: proves the deployed API reaches its database through the configured
   * (pooled) connection string.
   *
   * @throws ServiceUnavailableException (503) when the database cannot be reached. The cause
   * is logged here; the response is the generic error envelope, never connection details.
   */
  async ready(): Promise<ReadinessResponse> {
    try {
      await this.repository.ping();
    } catch (error) {
      this.logger.warn({ err: error }, 'Readiness check failed: database unreachable');
      throw new ServiceUnavailableException('Database unavailable', { cause: error });
    }
    return { status: 'ok', database: 'ok' };
  }
}
