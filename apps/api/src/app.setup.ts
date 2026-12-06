import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { createCorsOriginCheck } from './common/http/cors-origins';
import { requestIdMiddleware } from './common/middleware/request-id';
import { AppConfigService } from './config/app-config.service';
import { isWidgetPath, WIDGET_PATH_PREFIX, widgetBodyParser } from './public/widget-cors';

import type { INestApplication } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request } from 'express';

/**
 * HTTP hardening and cross-cutting middleware, shared by `main.ts` and the
 * integration tests so both run the exact same stack.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfigService);

  // Per-IP rate limits need the real client IP. Only Vercel's edge is trusted to set
  // X-Forwarded-For (it overwrites client-supplied values); elsewhere the header is ignored so a
  // client cannot spoof a fresh IP per request and dodge the limit.
  if (config.get('TRUST_PROXY')) {
    (app as NestExpressApplication).set('trust proxy', true);
  }

  app.useLogger(app.get(Logger));
  // Must run first: logs and error bodies read the id it assigns.
  app.use(requestIdMiddleware);
  // Secure default headers (CSP, HSTS, no sniffing, frame denial).
  app.use(helmet());
  // Widget API bodies are capped at 8 KB before Nest's own (100 KB) JSON parser sees them.
  app.use(WIDGET_PATH_PREFIX.slice(0, -1), widgetBodyParser);
  // Threat: any origin calling the API with the user's cookies (CSRF-style
  // reads). Only the configured dashboard origins are allowed; wildcard entries are limited
  // to our own Vercel preview hostnames (see cors-origins.ts).
  // The public widget API (/public/*) runs on customer sites and answers CORS itself, per bot and
  // without credentials (BotOriginGuard); `origin: false` hands those requests through untouched.
  const isAllowedOrigin = createCorsOriginCheck(config.get('CORS_ORIGINS'));
  app.enableCors((req: Request, callback: (err: Error | null, options: CorsOptions) => void) => {
    if (isWidgetPath(req.path)) {
      callback(null, { origin: false });
      return;
    }
    callback(null, {
      origin: (origin: string | undefined, done: (err: Error | null, allow?: boolean) => void) => {
        done(null, isAllowedOrigin(origin));
      },
      credentials: true,
    });
  });
  // Session tokens arrive as HttpOnly cookies (see auth/auth-cookies.ts).
  app.use(cookieParser());
  app.enableShutdownHooks();

  // API docs for developers only: production does not advertise its surface.
  if (config.get('NODE_ENV') !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('DocuBot API')
        .setDescription('Session auth uses HttpOnly cookies set by /auth/signup and /auth/login.')
        .addCookieAuth('access_token')
        .build(),
    );
    SwaggerModule.setup('docs', app, document);
  }
}
