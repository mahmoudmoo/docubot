import { fallbackMessage } from './fallback';

describe('fallbackMessage', () => {
  it.each([
    [
      'en',
      'ASK_EMAIL',
      "I couldn't find that in our documents. Leave your email and the team will get back to you.",
    ],
    ['en', 'SAY_ONLY', "I couldn't find that in our documents."],
    ['ar', 'ASK_EMAIL', 'مش لاقي المعلومة دي في ملفاتنا. سيب إيميلك والفريق هيرد عليك.'],
    ['ar', 'SAY_ONLY', 'مش لاقي المعلومة دي في ملفاتنا.'],
  ] as const)('%s / %s', (language, mode, expected) => {
    expect(fallbackMessage(language, mode)).toBe(expected);
  });
});
