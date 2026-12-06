import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { WidgetBot } from './public.repository';
import type { WidgetRequest } from './widget-cors';

/**
 * The bot `BotOriginGuard` resolved from the public key — the tenant of a widget request.
 *
 * @throws Error when the guard did not run (a wiring mistake), so the route fails closed
 * instead of running without a tenant.
 */
export function widgetBotFromContext(_data: unknown, context: ExecutionContext): WidgetBot {
  const bot = context.switchToHttp().getRequest<WidgetRequest>().widgetBot;
  if (!bot) {
    throw new Error('CurrentWidgetBot used without BotOriginGuard');
  }
  return bot;
}

export const CurrentWidgetBot = createParamDecorator(widgetBotFromContext);
