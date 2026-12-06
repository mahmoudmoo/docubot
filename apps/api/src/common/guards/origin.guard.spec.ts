import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { WidgetRoute } from '../../public/widget-route.decorator';
import { OriginGuard } from './origin.guard';

import type { AppConfigService } from '../../config/app-config.service';

const config = {
  get: () => ['https://docubot-web.vercel.app', 'https://docubot-web-*-team.vercel.app'],
} as unknown as AppConfigService;
const reflector = new Reflector();
const guard = new OriginGuard(config, reflector);

// A controller without widget metadata (plain object: the guard only reads its metadata).
const DashboardController = {};

@WidgetRoute()
class WidgetController {}

const handler = (): undefined => undefined;

function contextFor(
  method: string,
  headers: Record<string, string>,
  controller: object = DashboardController,
): ExecutionContext {
  const req = { method, get: (name: string) => headers[name.toLowerCase()] };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => controller,
  } as unknown as ExecutionContext;
}

describe('OriginGuard', () => {
  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('lets safe method %s through without Origin', (m) => {
    expect(guard.canActivate(contextFor(m, {}))).toBe(true);
  });

  it.each([
    ['an allowed Origin', { origin: 'https://docubot-web.vercel.app' }],
    ['a preview Origin', { origin: 'https://docubot-web-abc123-team.vercel.app' }],
    [
      'an allowed Referer when Origin is absent',
      { referer: 'https://docubot-web.vercel.app/en/login' },
    ],
  ])('allows a POST with %s', (_case, headers) => {
    expect(guard.canActivate(contextFor('POST', headers))).toBe(true);
  });

  it.each([
    ['no Origin or Referer', {}],
    ['a foreign Origin', { origin: 'https://evil.example' }],
    ['a "null" Origin', { origin: 'null' }],
    ['a foreign Referer', { referer: 'https://evil.example/page' }],
    ['a malformed Referer', { referer: 'not a url' }],
    ['a look-alike host', { origin: 'https://docubot-web.vercel.app.evil.example' }],
    // Origin wins over Referer: a foreign Origin cannot be rescued by a forged-looking Referer.
    [
      'a foreign Origin with a valid Referer',
      { origin: 'https://evil.example', referer: 'https://docubot-web.vercel.app/' },
    ],
  ])('rejects a POST with %s', (_case, headers) => {
    expect(() => guard.canActivate(contextFor('POST', headers))).toThrow(ForbiddenException);
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('checks %s too', (method) => {
    expect(() => guard.canActivate(contextFor(method, {}))).toThrow(ForbiddenException);
  });

  it('leaves cookie-less widget routes to the per-bot BotOriginGuard', () => {
    const customerSite = { origin: 'https://clinic.example' };
    expect(guard.canActivate(contextFor('POST', customerSite, WidgetController))).toBe(true);
    expect(() => guard.canActivate(contextFor('POST', customerSite))).toThrow(ForbiddenException);
  });
});
