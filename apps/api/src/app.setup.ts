import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { createCorsOriginCheck } from './common/http/cors-origins';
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
  // reads). Only the configured dashboard origins are allowed; wildcard entries are limited
  // to our own Vercel preview hostnames (see cors-origins.ts).
  const isAllowedOrigin = createCorsOriginCheck(config.get('CORS_ORIGINS'));
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
  });
  app.enableShutdownHooks();
}
