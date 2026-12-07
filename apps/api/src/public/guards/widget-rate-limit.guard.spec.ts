import { HttpException, type ExecutionContext } from '@nestjs/common';

import { WidgetRateLimitGuard, widgetRateLimitRules } from './widget-rate-limit.guard';

import type { RateLimitRepository } from '../../common/throttler/rate-limit.repository';
import type { AppConfigService } from '../../config/app-config.service';

const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';
const OTHER_VISITOR = '6f1d3a52-8c0e-4b9a-a7d4-0e2f5c9b1a63';
const bot = (id: string) => ({ id, widgetVisitorPerMinute: null, widgetDailyLimit: null });
const B1 = bot('b1');

describe('widgetRateLimitRules', () => {
  it('limits 20/min and 200/day per visitor + IP, then the bot quota', () => {
    const rules = widgetRateLimitRules(B1, VISITOR, '1.2.3.4', 2000);
    expect(rules.map(({ limit, ttlMs }) => [limit, ttlMs])).toEqual([
      [20, 60_000],
      [200, 86_400_000],
      [2000, 86_400_000],
    ]);
  });

  it('applies stricter per-bot overrides (the demo bot: 10/min, 500/day)', () => {
    const demo = { id: 'demo', widgetVisitorPerMinute: 10, widgetDailyLimit: 500 };
    const rules = widgetRateLimitRules(demo, VISITOR, '1.2.3.4', 2000);
    expect(rules.map(({ limit }) => limit)).toEqual([10, 200, 500]);
    // Same counters as without overrides: changing a limit does not reset anyone's window.
    expect(rules.map(({ key }) => key)).toEqual(
      widgetRateLimitRules(bot('demo'), VISITOR, '1.2.3.4', 2000).map(({ key }) => key),
    );
  });

  it('never lets a per-bot daily limit raise the deployment-wide cap', () => {
    const generous = { id: 'b1', widgetVisitorPerMinute: null, widgetDailyLimit: 10_000 };
    expect(widgetRateLimitRules(generous, VISITOR, '1.2.3.4', 2000)[2]?.limit).toBe(2000);
  });

  it('hashes keys, so no raw IP or visitor id is stored', () => {
    for (const { key } of widgetRateLimitRules(B1, VISITOR, '1.2.3.4', 2000)) {
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect(key).not.toContain('1.2.3.4');
    }
  });

  it('separates visitors, IPs and bots, but shares the bot quota between visitors', () => {
    const base = widgetRateLimitRules(B1, VISITOR, '1.2.3.4', 2000);
    const otherVisitor = widgetRateLimitRules(B1, OTHER_VISITOR, '1.2.3.4', 2000);
    const otherIp = widgetRateLimitRules(B1, VISITOR, '5.6.7.8', 2000);
    const otherBot = widgetRateLimitRules(bot('b2'), VISITOR, '1.2.3.4', 2000);

    expect(otherVisitor[0]?.key).not.toBe(base[0]?.key);
    expect(otherIp[0]?.key).not.toBe(base[0]?.key);
    expect(otherBot[0]?.key).not.toBe(base[0]?.key);
    expect(otherVisitor[2]?.key).toBe(base[2]?.key);
    expect(otherBot[2]?.key).not.toBe(base[2]?.key);
    expect(base[0]?.key).not.toBe(base[1]?.key);
  });
});

describe('WidgetRateLimitGuard', () => {
  function setup(hitsPerCall: number[], body: unknown = { visitorId: VISITOR }) {
    const hit = jest.fn();
    for (const hits of hitsPerCall) {
      hit.mockResolvedValueOnce({ hits, expiresAt: new Date(Date.now() + 42_000) });
    }
    const limits = { hit } as unknown as RateLimitRepository;
    const config = { get: () => 2000 } as unknown as AppConfigService;
    const headers: Record<string, string> = {};
    const req = {
      widgetBot: B1 as { id: string; widgetVisitorPerMinute: number | null },
      body,
      ip: '1.2.3.4',
    };
    const res = {
      setHeader: (name: string, value: string) => {
        Object.assign(headers, { [name]: value });
      },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    return { guard: new WidgetRateLimitGuard(limits, config), hit, headers, context, req };
  }

  it('counts the message in every window and lets it through under the limits', async () => {
    const { guard, hit, context } = setup([1, 1, 1]);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).toHaveBeenCalledTimes(3);
  });

  it('answers 429 with Retry-After once a visitor sends the 21st message in a minute', async () => {
    const { guard, hit, headers, context } = setup([21]);

    const error = await guard.canActivate(context).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as HttpException).getResponse()).toMatchObject({ code: 'RATE_LIMITED' });
    expect(headers['Retry-After']).toBe('42');
    // A blocked visitor does not eat into the day windows or the bot quota.
    expect(hit).toHaveBeenCalledTimes(1);
  });

  it("applies the bot's own per-visitor limit", async () => {
    const { guard, context, req } = setup([11]);
    req.widgetBot = { ...B1, widgetVisitorPerMinute: 10 };
    await expect(guard.canActivate(context)).rejects.toThrow(HttpException);
  });

  it('enforces the per-bot daily quota', async () => {
    const { guard, context } = setup([1, 1, 2001]);
    await expect(guard.canActivate(context)).rejects.toThrow(HttpException);
  });

  it('leaves an invalid visitor id to the validation pipe without counting', async () => {
    const { guard, hit, context } = setup([], { visitorId: 'nope' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('falls back to "unknown" when the IP is not known', async () => {
    const { guard, context, req, hit } = setup([1, 1, 1]);
    delete (req as { ip?: string }).ip;
    await guard.canActivate(context);
    expect(hit).toHaveBeenCalledWith(
      widgetRateLimitRules(B1, VISITOR, 'unknown', 2000)[0]?.key,
      60_000,
    );
  });

  it('fails closed when BotOriginGuard did not run first', async () => {
    const { guard, context, req } = setup([]);
    delete (req as { widgetBot?: unknown }).widgetBot;
    await expect(guard.canActivate(context)).rejects.toThrow('BotOriginGuard');
  });
});
