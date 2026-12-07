import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { WidgetErrorCode } from '@docubot/shared';

import { isOriginAllowed, pageOrigin } from '../allowed-origin';
import { PublicService } from '../public.service';
import {
  setWidgetCorsHeaders,
  setWidgetPreflightHeaders,
  type WidgetRequest,
} from '../widget-cors';

import type { Response } from 'express';

/**
 * Gate of every public widget route, preflights included: resolves the bot from `:publicKey` and
 * checks the page's `Origin` against the bot's allowed domains, then answers CORS for exactly
 * that origin.
 *
 * Threat: anyone can copy a public key from a customer's HTML and embed the bot on their own
 * site, spending the customer's AI quota and putting words in their mouth. Browsers always send
 * `Origin` on these cross-origin requests and pages cannot forge it, so the allow-list stops
 * that. Same-origin requests (the widget on the web app's own host) carry no `Origin`; see
 * `pageOrigin` for how those are recognised. A request without any page origin (curl, servers)
 * is rejected too: the API is for the widget only, and the rate limits and per-bot quota cap what a scripted client could still do.
 *
 * @throws NotFoundException (404) for an unknown or rotated key.
 * @throws ForbiddenException (403 `ORIGIN_NOT_ALLOWED`) when the origin is missing or not allowed.
 * The 403 carries no CORS headers, so the page cannot read it and the widget does not render.
 */
@Injectable()
export class BotOriginGuard implements CanActivate {
  constructor(private readonly service: PublicService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<WidgetRequest>();
    const res = http.getResponse<Response>();
    // The answer depends on the Origin, so shared caches must key on it.
    res.vary('Origin');

    const bot = await this.service.findBot(String(req.params.publicKey));
    const origin = pageOrigin((name) => req.get(name));
    if (origin === undefined || !isOriginAllowed(origin, bot.allowedDomains)) {
      throw new ForbiddenException({
        code: WidgetErrorCode.ORIGIN_NOT_ALLOWED,
        message: 'This website is not allowed to use this bot',
      });
    }
    setWidgetCorsHeaders(res, origin);
    if (req.method === 'OPTIONS') {
      setWidgetPreflightHeaders(res);
    }
    req.widgetBot = bot;
    return true;
  }
}
