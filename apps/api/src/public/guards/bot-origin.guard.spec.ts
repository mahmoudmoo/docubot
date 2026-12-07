import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';

import { BotOriginGuard } from './bot-origin.guard';

import type { WidgetBot } from '../public.repository';
import type { PublicService } from '../public.service';

const bot: WidgetBot = {
  id: 'b1',
  workspaceId: 'w1',
  name: 'Smile Assistant',
  welcomeMessage: 'Hi',
  color: '#4F46E5',
  suggestedQuestions: [],
  allowedDomains: ['smilecare.example', '*.clinic.example', 'localhost'],
  businessName: 'Smile Care',
  defaultLanguage: 'AUTO',
  widgetVisitorPerMinute: null,
  widgetDailyLimit: null,
};

function setup(found: WidgetBot | null = bot) {
  const service = {
    findBot: jest.fn(() => {
      if (!found) {
        throw new NotFoundException();
      }
      return Promise.resolve(found);
    }),
  };
  return { service, guard: new BotOriginGuard(service as unknown as PublicService) };
}

function contextFor(method: string, origin?: string, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = {};
  const requestHeaders = new Map(Object.entries({ ...extra, ...(origin ? { origin } : {}) }));
  const req: Record<string, unknown> = {
    method,
    params: { publicKey: 'bot_AAAAAAAAAAAAAAAA' },
    get: (name: string) => requestHeaders.get(name.toLowerCase()),
  };
  const res = {
    headers,
    setHeader: (name: string, value: string) => {
      Object.assign(headers, { [name]: value });
    },
    vary: (field: string) => {
      headers.Vary = field;
    },
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { context, req, headers };
}

describe('BotOriginGuard', () => {
  it.each([
    ['an exact host', 'https://smilecare.example'],
    ['a wildcard subdomain', 'https://book.clinic.example'],
    ['localhost on a dev port', 'http://localhost:5173'],
  ])('allows %s and echoes that origin without credentials', async (_label, origin) => {
    const { guard, service } = setup();
    const { context, req, headers } = contextFor('POST', origin);

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(service.findBot).toHaveBeenCalledWith('bot_AAAAAAAAAAAAAAAA');
    expect(req.widgetBot).toBe(bot);
    expect(headers['Access-Control-Allow-Origin']).toBe(origin);
    expect(headers.Vary).toBe('Origin');
    expect(headers['Access-Control-Expose-Headers']).toBe('Retry-After');
    expect(headers).not.toHaveProperty('Access-Control-Allow-Credentials');
    expect(headers).not.toHaveProperty('Access-Control-Allow-Methods');
  });

  it('adds the preflight headers to an allowed OPTIONS request', async () => {
    const { guard } = setup();
    const { context, headers } = contextFor('OPTIONS', 'https://smilecare.example');

    await guard.canActivate(context);

    expect(headers).toMatchObject({
      'Access-Control-Allow-Origin': 'https://smilecare.example',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  });

  it.each([
    ['a missing Origin', undefined],
    ['a foreign origin', 'https://evil.example'],
    ['a port-only look-alike', 'https://smilecare.example.evil.net:443'],
  ])('rejects %s with 403 ORIGIN_NOT_ALLOWED and no CORS headers', async (_label, origin) => {
    const { guard } = setup();
    const { context, headers } = contextFor('POST', origin);

    const error = await guard.canActivate(context).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      code: 'ORIGIN_NOT_ALLOWED',
    });
    expect(headers).not.toHaveProperty('Access-Control-Allow-Origin');
  });

  it("accepts a same-origin GET (no Origin header) by its Referer's origin", async () => {
    const { guard } = setup();
    const { context, req } = contextFor('GET', undefined, {
      referer: 'https://smilecare.example/en/demo',
      'sec-fetch-site': 'same-origin',
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.widgetBot).toBe(bot);
  });

  it('rejects a same-origin request whose Referer is not an allowed domain', async () => {
    const { guard } = setup();
    const { context } = contextFor('GET', undefined, {
      referer: 'https://evil.example/',
      'sec-fetch-site': 'same-origin',
    });

    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it('answers 404 for an unknown or rotated key, before looking at the origin', async () => {
    const { guard } = setup(null);
    const { context } = contextFor('GET', 'https://smilecare.example');

    await expect(guard.canActivate(context)).rejects.toThrow(NotFoundException);
  });
});
