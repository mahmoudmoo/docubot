/**
 * Cleans extracted text before it is stored and later chunked (DOC-11):
 * strips NUL bytes (Postgres `text` rejects them) and other control characters except tab and
 * newline, unifies line endings, collapses runs of spaces, trims every line and keeps at most one
 * blank line between paragraphs. Letters are never touched, so Arabic text stays intact.
 */
export function normalizeText(raw: string): string {
  return (
    raw
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex -- removing control characters is the point.
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
      .replace(/[^\S\n]+/g, ' ')
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/**
 * Glyph-level fixes for text recovered from PDFs.
 *
 * PDF producers often map Arabic glyphs to "presentation forms" (U+FB50–U+FEFF, one code point
 * per contextual shape). NFKC folds them back to the regular letters a visitor types, so the
 * text can be searched. Some fonts also map the dotted yeh and heh glyphs to their Persian/Urdu
 * code points (U+06CC, U+06BE); in Arabic text those are the same letters as U+064A and U+0647.
 * DocuBot serves Arabic and English only, so mapping them back is safe.
 */
export function normalizePdfGlyphs(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\u06CC/g, '\u064A')
    .replace(/\u06BE/g, '\u0647');
}
