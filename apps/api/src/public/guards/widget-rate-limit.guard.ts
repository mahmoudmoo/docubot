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

const hashKey = (parts: readonly string[]): string =>
  createHash('sha256').update(parts.join('|')).digest('hex');

/**
 * The counters one widget message increments, in check order. Per visitor the key is
 * visitorId + IP: a new visitor id alone (cleared `localStorage`) or a new IP alone (phone
 * switching networks) starts fresh counters, but a scripted client faking ids from one IP is
 * still capped by the per-bot quota. The bot quota is checked last, so one visitor who is
 * already blocked cannot burn the whole bot's daily budget.
 */
export function widgetRateLimitRules(
  botId: string,
  visitorId: string,
  ip: string,
  botPerDay: number,
): RateLimitRule[] {
  return [
    {
      key: hashKey(['widget', 'visitor-minute', botId, visitorId, ip]),
      limit: WIDGET_VISITOR_PER_MINUTE,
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
 * Rate limits of `POST /public/bots/:publicKey/chat` (every answer costs AI tokens): 20/min and
 * 200/day per visitor + IP, and `WIDGET_BOT_DAILY_LIMIT` per bot. Counters live in Postgres
 * (`RateLimitRepository`, fixed windows) because serverless instances share no memory.
 *
 * Runs after `BotOriginGuard`. A body without a valid visitor id is left to the validation pipe
 * (400), which runs next and never reaches the AI.
 *
 * @throws HttpException (429 `RATE_LIMITED`) with `Retry-After` in seconds.
 */
@Injectable()
export class WidgetRateLimitGuard implements CanActivate {
  private readonly botPerDay: number;

  constructor(
    private readonly limits: RateLimitRepository,
    config: AppConfigService,
  ) {
    this.botPerDay = config.get('WIDGET_BOT_DAILY_LIMIT');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<WidgetRequest>();
    const bot = req.widgetBot;
    if (!bot) {
      // Wiring error: this guard must come after BotOriginGuard. Fail closed.
      throw new Error('WidgetRateLimitGuard needs BotOriginGuard first');
    }
    const body = req.body as { visitorId?: unknown } | undefined;
    const visitor = VisitorIdSchema.safeParse(body?.visitorId);
    if (!visitor.success) {
      return true;
    }

    const rules = widgetRateLimitRules(bot.id, visitor.data, req.ip ?? 'unknown', this.botPerDay);
    for (const rule of rules) {
      const { hits, expiresAt } = await this.limits.hit(rule.key, rule.ttlMs);
      if (hits > rule.limit) {
        const seconds = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
        http.getResponse<Response>().setHeader('Retry-After', String(seconds));
        throw new HttpException(
          { code: ErrorCode.RATE_LIMITED, message: 'Too many messages. Please try again later.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }
}
