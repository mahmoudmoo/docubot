/**
 * Splits extracted document text into overlapping retrieval chunks.
 *
 * Sizes (tuning notes in docs/ARCHITECTURE.md → Ingestion):
 * - ~800 tokens per chunk: big enough to hold a whole answer (a price list section, a policy
 *   paragraph) with its context, small enough that one chunk is about one topic, so retrieval
 *   stays precise and a prompt can carry several chunks.
 * - ~120 tokens (15 %) of overlap: a sentence cut at a chunk border is still whole in one of
 *   the two chunks, without storing much duplicate text.
 * Tokens are approximated as 4 characters; Arabic text uses more tokens per character, so its
 * chunks are somewhat larger in tokens, still well inside the embedding model's input limit.
 */

/** Rough characters per token. Only used for sizing and display, never for billing. */
export const CHARS_PER_TOKEN = 4;
/** Target chunk size: ~800 tokens. */
export const DEFAULT_MAX_CHUNK_CHARS = 800 * CHARS_PER_TOKEN;
/** Overlap carried from the end of one chunk to the start of the next: ~120 tokens. */
export const DEFAULT_OVERLAP_CHARS = 120 * CHARS_PER_TOKEN;
/** Chunks shorter than this are noise (a stray line, a page number) and are dropped. */
export const MIN_CHUNK_CHARS = 40;

export interface Chunk {
  /** Position in the document, from 0, without gaps. */
  index: number;
  content: string;
  /** Approximate token count ({@link estimateTokens}). */
  tokenCount: number;
}

export interface ChunkOptions {
  /** Treat the text as Markdown: split on headings and prefix chunks with their heading. */
  markdown?: boolean;
  maxChars?: number;
  overlapChars?: number;
  minChars?: number;
}

/** Rough token estimate (≈ 4 characters per token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** A piece of text and the separator that goes before it when pieces are joined. */
interface Piece {
  text: string;
  sep: string;
}

interface Section {
  heading: string | null;
  body: string;
}

const PARAGRAPH_BREAK = /\n\s*\n/;
/** After Latin/Arabic sentence punctuation (. ! ? ؟ ۔ ،) followed by space, or at a line break. */
const SENTENCE_BREAK = /(?<=[.!?؟۔،])\s+|\n+/u;
const WORD_BREAK = /\s+/;
const MARKDOWN_HEADING = /^#{1,6}\s+\S/;

function nonEmpty(parts: string[]): string[] {
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/**
 * Recursive split: paragraphs, then sentences of paragraphs that are too long, then words of
 * sentences that are too long. Only a single "word" longer than a whole chunk (a pasted hash or
 * URL) is ever cut, because it cannot fit anywhere otherwise.
 */
function split(text: string, maxChars: number): Piece[] {
  const levels: [RegExp, string][] = [
    [PARAGRAPH_BREAK, '\n\n'],
    [SENTENCE_BREAK, ' '],
    [WORD_BREAK, ' '],
  ];
  const recurse = (part: string, level: number, sep: string): Piece[] => {
    if (part.length <= maxChars) {
      return [{ text: part, sep }];
    }
    const next = levels.at(level);
    if (!next) {
      const pieces: Piece[] = [];
      for (let start = 0; start < part.length; start += maxChars) {
        pieces.push({ text: part.slice(start, start + maxChars), sep: start === 0 ? sep : '' });
      }
      return pieces;
    }
    const [pattern, childSep] = next;
    return nonEmpty(part.split(pattern)).flatMap((child, i) =>
      recurse(child, level + 1, i === 0 ? sep : childSep),
    );
  };
  // Always split into paragraphs, so short paragraphs are re-joined with one consistent break.
  return nonEmpty(text.split(PARAGRAPH_BREAK)).flatMap((paragraph, i) =>
    recurse(paragraph, 1, i === 0 ? '' : '\n\n'),
  );
}

/** The last ≤ `maxChars` characters of `text`, starting at a word boundary. */
function overlapTail(text: string, maxChars: number): string {
  if (maxChars <= 0) {
    return '';
  }
  if (text.length <= maxChars) {
    return text;
  }
  const tail = text.slice(text.length - maxChars);
  const boundary = tail.search(/\s/);
  return boundary === -1 ? '' : tail.slice(boundary).trim();
}

/** Greedily packs pieces into chunks of at most `maxChars`, each starting with an overlap. */
function pack(pieces: Piece[], maxChars: number, overlapChars: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const joined = current.length > 0 ? `${current}${piece.sep}${piece.text}` : piece.text;
    if (joined.length <= maxChars) {
      current = joined;
      continue;
    }
    chunks.push(current);
    // Leave room for the piece itself; a piece is never longer than maxChars.
    const overlap = overlapTail(current, Math.min(overlapChars, maxChars - piece.text.length - 1));
    current = overlap.length > 0 ? `${overlap} ${piece.text}` : piece.text;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function sections(text: string, markdown: boolean): Section[] {
  if (!markdown) {
    return [{ heading: null, body: text }];
  }
  const result: Section[] = [];
  let heading: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    result.push({ heading, body: lines.join('\n') });
    lines = [];
  };
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
    }
    if (!inFence && MARKDOWN_HEADING.test(line)) {
      flush();
      heading = line.trim();
      continue;
    }
    lines.push(line);
  }
  flush();
  return result;
}

/**
 * Splits `text` into overlapping chunks (see the module comment for the sizes).
 *
 * With `markdown`, every heading starts a new chunk and each chunk is prefixed with its nearest
 * heading, so a chunk cut from the middle of a section still says what it is about.
 */
export function chunkText(text: string, options: ChunkOptions = {}): Chunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const minChars = options.minChars ?? MIN_CHUNK_CHARS;
  const normalized = text.replace(/\r\n?/g, '\n');

  const contents: string[] = [];
  for (const { heading, body } of sections(normalized, options.markdown === true)) {
    if (body.trim().length === 0) {
      continue;
    }
    const prefix = heading === null ? '' : `${heading}\n\n`;
    const room = Math.max(1, maxChars - prefix.length);
    for (const content of pack(split(body, room), room, overlapChars)) {
      contents.push(`${prefix}${content}`);
    }
  }

  // A tiny document is still worth one chunk; tiny fragments of a bigger one are noise.
  const kept =
    contents.length <= 1 ? contents : contents.filter((content) => content.length >= minChars);
  return kept.map((content, index) => ({ index, content, tokenCount: estimateTokens(content) }));
}
