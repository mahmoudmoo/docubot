import { Injectable } from '@nestjs/common';

import { WIDGET_LEADS_PER_HOUR } from '@docubot/shared';

import { hashKey, type RateLimitRule, VisitorRateLimitGuard } from './widget-rate-limit.guard';

import type { WidgetBot } from '../public.repository';

const HOUR_MS = 60 * 60_000;

/**
 * The lead window: 5 emails per hour per visitor of a bot. Keyed on the visitor id alone (not
 * the IP) so a visitor switching networks cannot reset it; a script inventing visitor ids gains
 * nothing either, because a lead needs an unanswered conversation of that same visitor, and
 * starting one goes through the chat limits.
 */
export function leadRateLimitRules(botId: string, visitorId: string): RateLimitRule[] {
  return [
    {
      key: hashKey(['widget', 'lead-hour', botId, visitorId]),
      limit: WIDGET_LEADS_PER_HOUR,
      ttlMs: HOUR_MS,
    },
  ];
}

/**
 * Rate limit of `POST /public/bots/:publicKey/conversations/:conversationId/lead`.
 *
 * Threat: the endpoint writes visitor-supplied emails into the owner's dashboard; without a cap
 * a script could flood a conversation (and the owner's follow-up list) with junk addresses.
 *
 * @throws HttpException (429 `RATE_LIMITED`) with `Retry-After` in seconds.
 */
@Injectable()
export class LeadRateLimitGuard extends VisitorRateLimitGuard {
  protected readonly limitMessage = 'Too many attempts. Please try again later.';

  protected rules(bot: Pick<WidgetBot, 'id'>, visitorId: string): RateLimitRule[] {
    return leadRateLimitRules(bot.id, visitorId);
  }
}
