import { widgetBotFromContext } from './current-widget-bot.decorator';

import type { ExecutionContext } from '@nestjs/common';

const contextWith = (req: object) =>
  ({ switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;

describe('CurrentWidgetBot', () => {
  it('returns the bot resolved by BotOriginGuard', () => {
    const bot = { id: 'b1' };
    expect(widgetBotFromContext(undefined, contextWith({ widgetBot: bot }))).toBe(bot);
  });

  it('fails closed when the guard did not run', () => {
    expect(() => widgetBotFromContext(undefined, contextWith({}))).toThrow('BotOriginGuard');
  });
});
