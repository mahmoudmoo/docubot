/** Languages DocuBot answers in. Matches the Prisma `Language` enum in lower case. */
export type AnswerLanguage = 'ar' | 'en';

const ARABIC_LETTER = /\p{Script=Arabic}/u;
const ANY_LETTER = /\p{L}/u;

/**
 * Picks the answer language from the visitor's own text: Arabic when at least half of its
 * letters are Arabic script, otherwise English. Counting letters (not characters) keeps
 * digits, punctuation and emoji from tipping the balance, and a mixed question such as
 * "الكشف بكام in EGP?" still counts as Arabic.
 */
export function detectLanguage(text: string): AnswerLanguage {
  let letters = 0;
  let arabic = 0;
  for (const char of text) {
    if (!ANY_LETTER.test(char)) continue;
    letters++;
    if (ARABIC_LETTER.test(char)) arabic++;
  }
  return letters > 0 && arabic * 2 >= letters ? 'ar' : 'en';
}
