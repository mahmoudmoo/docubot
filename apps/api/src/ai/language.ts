/** Languages DocuBot answers in. Matches the Prisma `Language` enum in lower case. */
export type AnswerLanguage = 'ar' | 'en';

const ARABIC_LETTER = /\p{Script=Arabic}/u;
const ANY_LETTER = /\p{L}/u;

/** Share of Arabic-script letters from which a text counts as Arabic. */
export const ARABIC_LETTER_SHARE = 0.3;

/**
 * Language detector: picks the answer language from the visitor's own text — Arabic when at
 * least 30 % of its letters are Arabic script, otherwise English. Counting letters (not
 * characters) keeps digits, punctuation and emoji from tipping the balance. The low share is
 * deliberate: Egyptian visitors mix Latin brand names into Arabic questions ("AXA تأمين"), and
 * such a question still wants an Arabic answer.
 */
export function detectLanguage(text: string): AnswerLanguage {
  let letters = 0;
  let arabic = 0;
  for (const char of text) {
    if (!ANY_LETTER.test(char)) continue;
    letters++;
    if (ARABIC_LETTER.test(char)) arabic++;
  }
  return letters > 0 && arabic >= letters * ARABIC_LETTER_SHARE ? 'ar' : 'en';
}
