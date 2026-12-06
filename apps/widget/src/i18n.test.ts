import { describe, expect, it } from 'vitest';

import { format, messagesFor, textDirection } from './i18n';

describe('i18n', () => {
  it('has the same keys in English and Arabic', () => {
    expect(Object.keys(messagesFor('ar')).sort()).toEqual(Object.keys(messagesFor('en')).sort());
  });

  it('formats placeholders as plain text and leaves unknown ones', () => {
    expect(format('Hi {name} {other}', { name: '<b>' })).toBe('Hi <b> {other}');
  });

  it.each([
    ['الكشف بكام؟', 'rtl'],
    ['AXA تأمين؟', 'rtl'],
    ['What are your opening hours?', 'ltr'],
    ['123 ؟', 'ltr'],
  ] as const)('%s reads %s', (text, dir) => {
    expect(textDirection(text)).toBe(dir);
  });
});
