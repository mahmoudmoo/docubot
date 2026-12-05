import { detectLanguage } from './language';

describe('detectLanguage', () => {
  it.each([
    ['الكشف بكام؟', 'ar'],
    ['بتقبلوا تأمين إيه؟', 'ar'],
    ['What are your opening hours?', 'en'],
    ['الكشف بكام in EGP?', 'ar'],
    ['How much is كشف?', 'en'],
    ['', 'en'],
    ['123 ?!', 'en'],
  ] as const)('detects %j as %s', (text, expected) => {
    expect(detectLanguage(text)).toBe(expected);
  });
});
