import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AppConfigService } from '../../config/app-config.service';
import { IS_WIDGET_ROUTE_KEY } from '../../public/widget-route.decorator';
import { createCorsOriginCheck } from '../http/cors-origins';

import type { Request } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Origin of a URL string, or undefined when it is not a valid absolute URL. */
function originOf(value: string): string | undefined {
  try {
    const { origin } = new URL(value);
    return origin === 'null' ? undefined : origin;
  } catch {
    return undefined;
  }
}

/**
 * Global CSRF defense in depth, on top of `SameSite` cookies: every state-changing request
 * (anything but GET/HEAD/OPTIONS) must come from an allowed dashboard origin.
 *
 * Threat: a malicious page making the user's browser POST to the API with their cookies.
 * Browsers always send `Origin` on cross-origin POSTs and cannot be made to forge it, so checking
 * it against the `CORS_ORIGINS` allow-list blocks the request. `Referer` is the fallback for old
 * clients that omit `Origin`. A request with neither is rejected (fail closed).
 *
 * Routes marked `@WidgetRoute()` are skipped: they are cookie-less and run on customer sites,
 * so they check the `Origin` against the bot's own allowed domains instead (`BotOriginGuard`).
 *
 * @throws ForbiddenException (403 `FORBIDDEN`) when the origin is missing or not allowed.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly isAllowed: (origin: string | undefined) => boolean;

  constructor(
    config: AppConfigService,
    private readonly reflector: Reflector,
  ) {
    this.isAllowed = createCorsOriginCheck(config.get('CORS_ORIGINS'));
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      return true;
    }
    const isWidgetRoute = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_WIDGET_ROUTE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isWidgetRoute === true) {
      return true;
    }
    const origin = req.get('origin');
    const referer = req.get('referer');
    const source = origin ?? (referer === undefined ? undefined : originOf(referer));
    // createCorsOriginCheck lets `undefined` through (non-browser CORS); here it must not.
    if (source === undefined || !this.isAllowed(source)) {
      throw new ForbiddenException('Request origin not allowed');
    }
    return true;
  }
}
