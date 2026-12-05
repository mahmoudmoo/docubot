export interface TextChunk {
  content: string;
  tokenCount: number;
}

/** Default maximum chunk size in characters (~200 tokens): small enough for precise citations. */
export const DEFAULT_MAX_CHUNK_CHARS = 800;

/**
 * Rough token estimate (≈ 4 characters per token). Only used for display and budgeting,
 * never for billing, so an approximation is enough.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function splitLongParagraph(paragraph: string, maxChars: number): string[] {
  const parts: string[] = [];
  let rest = paragraph;
  while (rest.length > maxChars) {
    // Prefer to cut at the last whitespace so words are not split in half.
    const cut = rest.lastIndexOf(' ', maxChars);
    const at = cut > 0 ? cut : maxChars;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest.length > 0) {
    parts.push(rest);
  }
  return parts;
}

/**
 * Splits extracted document text into retrieval chunks. Paragraphs (blank-line separated) are
 * kept together and packed greedily up to `maxChars`, so each chunk is a coherent passage that
 * can be cited on its own; paragraphs longer than `maxChars` are split at word boundaries.
 */
export function chunkText(text: string, maxChars = DEFAULT_MAX_CHUNK_CHARS): TextChunk[] {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .flatMap((paragraph) => splitLongParagraph(paragraph, maxChars));

  const chunks: string[] = [];
  let current = '';
  for (const paragraph of paragraphs) {
    if (current.length > 0 && current.length + 2 + paragraph.length > maxChars) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current.length > 0 ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.map((content) => ({ content, tokenCount: estimateTokens(content) }));
}
