import { describe, expect, it } from 'vitest';

import {
  BOT_PUBLIC_KEY_PATTERN,
  DEMO_BOT_PER_DAY,
  DEMO_BOT_PUBLIC_KEY,
  DEMO_VISITOR_PER_MINUTE,
  resolveDemoBotKey,
} from './demo';
import { WIDGET_BOT_PER_DAY_DEFAULT, WIDGET_VISITOR_PER_MINUTE } from './widget';

describe('demo bot constants', () => {
  it('uses a well-formed public key', () => {
    expect(DEMO_BOT_PUBLIC_KEY).toMatch(BOT_PUBLIC_KEY_PATTERN);
  });

  it('is stricter than a customer bot', () => {
    expect(DEMO_VISITOR_PER_MINUTE).toBe(10);
    expect(DEMO_BOT_PER_DAY).toBe(500);
    expect(DEMO_VISITOR_PER_MINUTE).toBeLessThan(WIDGET_VISITOR_PER_MINUTE);
    expect(DEMO_BOT_PER_DAY).toBeLessThan(WIDGET_BOT_PER_DAY_DEFAULT);
  });
});

describe('resolveDemoBotKey', () => {
  it('uses a configured, well-formed key (trimmed)', () => {
    expect(resolveDemoBotKey(' bot_ABCDEFGHijkl1234 ')).toBe('bot_ABCDEFGHijkl1234');
  });

  it.each([
    undefined,
    '',
    '   ',
    'bot_short',
    'bot_ABCDEFGHijkl1234"><script>',
    'key_ABCDEFGHijkl1234',
  ])('falls back to the default key for %j', (value) => {
    expect(resolveDemoBotKey(value)).toBe(DEMO_BOT_PUBLIC_KEY);
  });
});
