import { describe, expect, it } from 'vitest';

import { getDirection, routing } from './routing';

describe('routing', () => {
  it('serves exactly ar and en, defaulting to Arabic', () => {
    expect([...routing.locales]).toEqual(['ar', 'en']);
    expect(routing.defaultLocale).toBe('ar');
  });

  it('remembers the choice in the NEXT_LOCALE cookie', () => {
    expect(routing.localeCookie).toMatchObject({ name: 'NEXT_LOCALE' });
  });

  it('maps Arabic to rtl and English to ltr', () => {
    expect(getDirection('ar')).toBe('rtl');
    expect(getDirection('en')).toBe('ltr');
  });
});
