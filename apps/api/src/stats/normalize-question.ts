/** Arabic combining marks (harakat, shadda, sukun, dagger alef): U+064B–U+065F and U+0670. */
const ARABIC_MARKS = /[ً-ٰٟ]/gu;
const TATWEEL = /ـ/gu;
/** Arabic-Indic and Extended Arabic-Indic digits, mapped onto 0-9. */
const EASTERN_DIGITS = /[٠-٩۰-۹]/gu;
const PUNCTUATION_AND_SYMBOLS = /[\p{P}\p{S}]/gu;
const WHITESPACE = /\s+/gu;

const LETTER_VARIANTS = new Map<string, string>([
  // alef with hamza / madda / wasla -> bare alef
  ['أ', 'ا'],
  ['إ', 'ا'],
  ['آ', 'ا'],
  ['ٱ', 'ا'],
  // alef maqsura and Persian yeh -> yaa
  ['ى', 'ي'],
  ['ی', 'ي'],
  // hamza carriers -> their base letter
  ['ؤ', 'و'],
  ['ئ', 'ي'],
  // taa marbuta -> haa (the way most Egyptians type it informally)
  ['ة', 'ه'],
]);
const LETTER_VARIANT_PATTERN = /[أإآٱىیؤئة]/gu;

const digitOf = (char: string): string => {
  const code = char.charCodeAt(0);
  return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
};

/**
 * The grouping key of "Top questions": two visitors who asked the same thing in slightly
 * different spelling must land in the same bucket. Lower-cases, trims and collapses spaces,
 * drops punctuation (`?`, `؟`, `،`, emoji), diacritics and tatweel, and unifies the Arabic
 * letter variants people type interchangeably (alef forms, alef maqsura/yaa, taa marbuta).
 * Semantic clustering ("how much" vs "what's the price") is deliberately out of scope.
 */
export function normalizeQuestion(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(ARABIC_MARKS, '')
    .replace(TATWEEL, '')
    .replace(EASTERN_DIGITS, digitOf)
    .replace(LETTER_VARIANT_PATTERN, (char) => LETTER_VARIANTS.get(char) ?? char)
    .replace(PUNCTUATION_AND_SYMBOLS, ' ')
    .replace(WHITESPACE, ' ')
    .trim();
}
