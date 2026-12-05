import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { requestIdMiddleware } from './common/middleware/request-id';
import { AppConfigService } from './config/app-config.service';

import type { INestApplication } from '@nestjs/common';

/**
 * HTTP hardening and cross-cutting middleware, shared by `main.ts` and the
 * integration tests so both run the exact same stack.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfigService);

  app.useLogger(app.get(Logger));
  // Must run first: logs and error bodies read the id it assigns.
  app.use(requestIdMiddleware);
  // Secure default headers (CSP, HSTS, no sniffing, frame denial).
  app.use(helmet());
  // Threat: any origin calling the API with the user's cookies (CSRF-style
  // reads). Only the configured dashboard origins are allowed.
  app.enableCors({ origin: config.get('CORS_ORIGINS'), credentials: true });
  app.enableShutdownHooks();
}
