import { describe, expect, it } from 'vitest';

import { isolateInline, isolateLtrRuns } from './bidi';

const LRI = String.fromCharCode(0x2066);
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
const lri = (run: string) => `${LRI}${run}${PDI}`;

describe('isolateLtrRuns', () => {
  it('isolates a phone number in Arabic text and keeps the final period outside', () => {
    expect(isolateLtrRuns('يمكنك الحجز بالتليفون على الرقم: 0100 000 0000.')).toBe(
      `يمكنك الحجز بالتليفون على الرقم: ${lri('0100 000 0000')}.`,
    );
  });

  it('isolates an English brand inside Arabic text', () => {
    expect(isolateLtrRuns('احجز عبر Google Maps الآن')).toBe(`احجز عبر ${lri('Google Maps')} الآن`);
  });

  it('does not swallow the neighbouring Arabic word after a number', () => {
    expect(isolateLtrRuns('سعر الكشف 300 جنيه')).toBe(`سعر الكشف ${lri('300')} جنيه`);
  });

  it('isolates emails and URLs as one run', () => {
    expect(isolateLtrRuns('راسلنا على info@clinic.com')).toBe(
      `راسلنا على ${lri('info@clinic.com')}`,
    );
  });

  it('leaves pure LTR text untouched', () => {
    expect(isolateLtrRuns('Call 0100 000 0000.')).toBe('Call 0100 000 0000.');
  });
});

describe('isolateInline', () => {
  it('wraps an Arabic name in an English sentence', () => {
    expect(`Answers from ${isolateInline('عيادات الامل')}'s documents`).toBe(
      `Answers from ${FSI}عيادات الامل${PDI}'s documents`,
    );
  });

  it('wraps an English name too', () => {
    expect(isolateInline('Acme')).toBe(`${FSI}Acme${PDI}`);
  });
});
