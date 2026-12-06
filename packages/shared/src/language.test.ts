import { describe, expect, it } from 'vitest';

import { detectLanguage } from './language';

describe('detectLanguage', () => {
  it.each([
    ['الكشف بكام؟', 'ar'],
    ['بتقبلوا تأمين إيه؟', 'ar'],
    ['What are your opening hours?', 'en'],
    ['الكشف بكام in EGP?', 'ar'],
    // 3 Latin + 5 Arabic letters: a brand name inside an Arabic question.
    ['AXA تأمين', 'ar'],
    // Exactly 30 % Arabic letters (3 of 10) counts as Arabic.
    ['abcdefg ابت', 'ar'],
    // Just under 30 % (3 of 11).
    ['abcdefgh ابت', 'en'],
    ['How much is كشف?', 'en'],
    ['Do you accept AXA insurance?', 'en'],
    ['', 'en'],
    ['123 ?!', 'en'],
  ] as const)('detects %j as %s', (text, expected) => {
    expect(detectLanguage(text)).toBe(expected);
  });
});
