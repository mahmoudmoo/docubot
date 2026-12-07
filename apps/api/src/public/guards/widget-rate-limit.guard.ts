import { createHash } from 'node:crypto';

import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

import {
  ErrorCode,
  VisitorIdSchema,
  WIDGET_VISITOR_PER_DAY,
  WIDGET_VISITOR_PER_MINUTE,
} from '@docubot/shared';

import { RateLimitRepository } from '../../common/throttler/rate-limit.repository';
import { AppConfigService } from '../../config/app-config.service';

import type { WidgetBot } from '../public.repository';
import type { WidgetRequest } from '../widget-cors';
import type { Response } from 'express';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export interface RateLimitRule {
  /** Counter key in `RateLimitBucket`: a SHA-256, so no raw IP or visitor id is stored. */
  key: string;
  limit: number;
  ttlMs: number;
}

export const hashKey = (parts: readonly string[]): string =>
  createHash('sha256').update(parts.join('|')).digest('hex');

/** What the widget limits need to know about a bot: its id and its optional overrides. */
export type WidgetLimitBot = Pick<WidgetBot, 'id' | 'widgetVisitorPerMinute' | 'widgetDailyLimit'>;

/**
 * The counters one widget message increments, in check order. Per visitor the key is
 * visitorId + IP: a new visitor id alone (cleared `localStorage`) or a new IP alone (phone
 * switching networks) starts fresh counters, but a scripted client faking ids from one IP is
 * still capped by the per-bot quota. The bot quota is checked last, so one visitor who is
 * already blocked cannot burn the whole bot's daily budget.
 *
 * A bot may carry stricter overrides (the public demo bot, DOC-24). The daily override can only
 * lower `globalBotPerDay` (`WIDGET_BOT_DAILY_LIMIT`), never raise it, so the deployment-wide cost
 * cap always holds.
 */
export function widgetRateLimitRules(
  bot: WidgetLimitBot,
  visitorId: string,
  ip: string,
  globalBotPerDay: number,
): RateLimitRule[] {
  const botId = bot.id;
  const botPerDay = Math.min(bot.widgetDailyLimit ?? globalBotPerDay, globalBotPerDay);
  return [
    {
      key: hashKey(['widget', 'visitor-minute', botId, visitorId, ip]),
      limit: bot.widgetVisitorPerMinute ?? WIDGET_VISITOR_PER_MINUTE,
      ttlMs: MINUTE_MS,
    },
    {
      key: hashKey(['widget', 'visitor-day', botId, visitorId, ip]),
      limit: WIDGET_VISITOR_PER_DAY,
      ttlMs: DAY_MS,
    },
    { key: hashKey(['widget', 'bot-day', botId]), limit: botPerDay, ttlMs: DAY_MS },
  ];
}

/**
 * Shared mechanics of the public widget rate limits: read the visitor id from the body, count one
 * hit in every window of `rules()` (in order) and answer 429 with `Retry-After` at the first
 * window over its limit. Counters live in Postgres (`RateLimitRepository`, fixed windows)
 * because serverless instances share no memory.
 *
 * Runs after `BotOriginGuard`. A body without a valid visitor id is left to the validation pipe
 * (400), which runs next and does no work.
 *
 * `@Injectable()` here so subclasses without their own constructor inherit its DI metadata.
 */
@Injectable()
export abstract class VisitorRateLimitGuard implements CanActivate {
  constructor(private readonly limits: RateLimitRepository) {}

  /** The windows one request counts against, in check order. */
  protected abstract rules(bot: WidgetBot, visitorId: string, ip: string): RateLimitRule[];

  /** Human-readable 429 message (clients branch on the `RATE_LIMITED` code). */
  protected abstract readonly limitMessage: string;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<WidgetRequest>();
    const bot = req.widgetBot;
    if (!bot) {
      // Wiring error: this guard must come after BotOriginGuard. Fail closed.
      throw new Error(`${this.constructor.name} needs BotOriginGuard first`);
    }
    const body = req.body as { visitorId?: unknown } | undefined;
    const visitor = VisitorIdSchema.safeParse(body?.visitorId);
    if (!visitor.success) {
      return true;
    }

    for (const rule of this.rules(bot, visitor.data, req.ip ?? 'unknown')) {
      const { hits, expiresAt } = await this.limits.hit(rule.key, rule.ttlMs);
      if (hits > rule.limit) {
        const seconds = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
        http.getResponse<Response>().setHeader('Retry-After', String(seconds));
        throw new HttpException(
          { code: ErrorCode.RATE_LIMITED, message: this.limitMessage },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }
}

/**
 * Rate limits of `POST /public/bots/:publicKey/chat` (every answer costs AI tokens): 20/min and
 * 200/day per visitor + IP, and `WIDGET_BOT_DAILY_LIMIT` per bot — or the bot's stricter
 * overrides (`widgetVisitorPerMinute`, `widgetDailyLimit`).
 *
 * @throws HttpException (429 `RATE_LIMITED`) with `Retry-After` in seconds.
 */
@Injectable()
export class WidgetRateLimitGuard extends VisitorRateLimitGuard {
  protected readonly limitMessage = 'Too many messages. Please try again later.';
  private readonly botPerDay: number;

  constructor(limits: RateLimitRepository, config: AppConfigService) {
    super(limits);
    this.botPerDay = config.get('WIDGET_BOT_DAILY_LIMIT');
  }

  protected rules(bot: WidgetBot, visitorId: string, ip: string): RateLimitRule[] {
    return widgetRateLimitRules(bot, visitorId, ip, this.botPerDay);
  }
}
