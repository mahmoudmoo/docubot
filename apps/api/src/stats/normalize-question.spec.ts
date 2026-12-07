import { normalizeQuestion } from './normalize-question';

describe('normalizeQuestion', () => {
  it('lower-cases, trims, drops punctuation and collapses spaces', () => {
    expect(normalizeQuestion('  Do you   ACCEPT insurance?! ')).toBe('do you accept insurance');
  });

  it('treats Arabic and Latin question marks and commas the same', () => {
    expect(normalizeQuestion('الكشف بكام؟')).toBe(normalizeQuestion('الكشف بكام'));
    expect(normalizeQuestion('مواعيد، العيادة')).toBe('مواعيد العياده');
  });

  it('removes diacritics and tatweel', () => {
    expect(normalizeQuestion('الكَشْـــف بكام')).toBe('الكشف بكام');
  });

  it('unifies alef, yaa and taa marbuta variants', () => {
    expect(normalizeQuestion('أسعار إيه؟')).toBe(normalizeQuestion('اسعار ايه'));
    expect(normalizeQuestion('على')).toBe(normalizeQuestion('علي'));
    expect(normalizeQuestion('العيادة')).toBe(normalizeQuestion('العياده'));
    expect(normalizeQuestion('مسئول')).toBe('مسيول');
  });

  it('maps Arabic-Indic digits to Latin digits', () => {
    expect(normalizeQuestion('فرع ١٢ و ۳')).toBe('فرع 12 و 3');
  });

  it('returns an empty string for punctuation-only input', () => {
    expect(normalizeQuestion(' ?!؟ 😀 ')).toBe('');
  });
});
