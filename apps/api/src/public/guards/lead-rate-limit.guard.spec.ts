import { HttpException, type ExecutionContext } from '@nestjs/common';

import { LeadRateLimitGuard, leadRateLimitRules } from './lead-rate-limit.guard';

import type { RateLimitRepository } from '../../common/throttler/rate-limit.repository';

const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';
const OTHER_VISITOR = '6f1d3a52-8c0e-4b9a-a7d4-0e2f5c9b1a63';

describe('leadRateLimitRules', () => {
  it('allows 5 leads per hour per visitor of a bot, under a hashed key', () => {
    const [rule, ...rest] = leadRateLimitRules('b1', VISITOR);
    expect(rest).toEqual([]);
    expect(rule).toMatchObject({ limit: 5, ttlMs: 3_600_000 });
    expect(rule?.key).toMatch(/^[0-9a-f]{64}$/);
  });

  it('separates visitors and bots', () => {
    const base = leadRateLimitRules('b1', VISITOR)[0]?.key;
    expect(leadRateLimitRules('b1', OTHER_VISITOR)[0]?.key).not.toBe(base);
    expect(leadRateLimitRules('b2', VISITOR)[0]?.key).not.toBe(base);
  });
});

describe('LeadRateLimitGuard', () => {
  function setup(hits: number) {
    const hit = jest.fn().mockResolvedValue({ hits, expiresAt: new Date(Date.now() + 600_000) });
    const headers: Record<string, string> = {};
    const req = { widgetBot: { id: 'b1' }, body: { visitorId: VISITOR }, ip: '1.2.3.4' };
    const res = {
      setHeader: (name: string, value: string) => {
        Object.assign(headers, { [name]: value });
      },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    const guard = new LeadRateLimitGuard({ hit } as unknown as RateLimitRepository);
    return { guard, hit, headers, context, req };
  }

  it('lets the 5th lead of the hour through', async () => {
    const { guard, hit, context } = setup(5);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).toHaveBeenCalledWith(leadRateLimitRules('b1', VISITOR)[0]?.key, 3_600_000);
  });

  it('answers the 6th with 429 RATE_LIMITED and Retry-After', async () => {
    const { guard, headers, context } = setup(6);

    const error = await guard.canActivate(context).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as HttpException).getResponse()).toMatchObject({ code: 'RATE_LIMITED' });
    expect(headers['Retry-After']).toBe('600');
  });

  it('fails closed when BotOriginGuard did not run first', async () => {
    const { guard, context, req } = setup(1);
    delete (req as { widgetBot?: unknown }).widgetBot;
    await expect(guard.canActivate(context)).rejects.toThrow(
      'LeadRateLimitGuard needs BotOriginGuard first',
    );
  });
});
