/**
 * Splits extracted document text into small, topic-focused retrieval chunks.
 *
 * Why small and focused (DOC-27): an embedding is the average meaning of its whole text, so a
 * chunk that mixes opening hours, prices and booking — in English and Arabic — matches each of
 * those questions only weakly. Real `gemini-embedding-001` scored such a chunk ≈ 0.62 for a
 * question it literally answers. One chunk per topic and per language keeps scores high.
 *
 * Sizes (tuning notes in docs/ARCHITECTURE.md → Chunking):
 * - ≤ ~250 tokens (1 000 characters) per chunk: a whole price-list section or policy paragraph,
 *   but rarely two topics.
 * - ~38 tokens (150 characters, 15 %) of overlap, only when one topic is longer than a chunk, so
 *   a sentence cut at the border is still whole in one of the two chunks.
 * Tokens are approximated as 4 characters; Arabic uses more tokens per character, still far
 * inside the embedding model's input limit.
 */

/** Rough characters per token. Only used for sizing and display, never for billing. */
export const CHARS_PER_TOKEN = 4;
/** Target chunk size: ~250 tokens. */
export const DEFAULT_MAX_CHUNK_CHARS = 1000;
/** Overlap carried from the end of one chunk to the start of the next (same topic only). */
export const DEFAULT_OVERLAP_CHARS = 150;
/** One-line fragments shorter than this join a neighbour of the same script, or are dropped. */
export const MIN_CHUNK_CHARS = 40;
/** Longest line still treated as a plain-text heading ("Opening hours", "مواعيد العمل"). */
export const MAX_TITLE_CHARS = 60;

export interface Chunk {
  /** Position in the document, from 0, without gaps. */
  index: number;
  content: string;
  /** Approximate token count ({@link estimateTokens}). */
  tokenCount: number;
}

export interface ChunkOptions {
  /** Treat the text as Markdown: split on `#` headings and prefix chunks with their heading. */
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

/** The writing system of a text: Arabic, Latin, or neither (numbers, symbols). */
type Script = 'ar' | 'latin' | null;

/** Consecutive text about one topic in one script; never packed together with another. */
interface Topic {
  script: Script;
  text: string;
  /** Only a heading so far: the next text of the same script belongs to it. */
  headingOnly: boolean;
  /** A whole `Q:`/`A:` pair: never split by script, and never merged into another topic. */
  faq: boolean;
}

const PARAGRAPH_BREAK = /\n\s*\n/;
/** After Latin/Arabic sentence punctuation (. ! ? ؟ ۔ ،) followed by space, or at a line break. */
const SENTENCE_BREAK = /(?<=[.!?؟۔،])\s+|\n+/u;
const WORD_BREAK = /\s+/;
const MARKDOWN_HEADING = /^#{1,6}\s+\S/;
const ARABIC_LETTER = /\p{Script=Arabic}/gu;
const LATIN_LETTER = /\p{Script=Latin}/gu;
/** Bullets and numbered items are content, not headings. */
const LIST_ITEM = /^([-*•–]|\d+[.)])\s/u;
/** Sentences end with punctuation; headings do not (a trailing colon is fine: "Prices:"). */
const SENTENCE_END = /[.!?؟۔,،;؛]$/u;
/** FAQ entries are stored as `Q: …\nA: …` (documents/text-entry.ts); FAQ files often look alike. */
const FAQ_QUESTION = 'Q:';
/** An answer line anywhere in a paragraph (the question may span several lines). */
const FAQ_ANSWER = /^A:/mu;

function nonEmpty(parts: string[]): string[] {
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/** The script most letters of `text` are written in. */
function scriptOf(text: string): Script {
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  if (arabic === 0 && latin === 0) {
    return null;
  }
  return arabic >= latin ? 'ar' : 'latin';
}

/**
 * Whether a line looks like a plain-text heading: short, a few words, no sentence punctuation,
 * not a list item. A false positive only starts a new chunk early, so the test stays simple.
 */
export function isTitleLine(line: string): boolean {
  const text = line.trim();
  return (
    text.length >= 2 &&
    text.length <= MAX_TITLE_CHARS &&
    text.split(/\s+/).length <= 8 &&
    /\p{L}/u.test(text) &&
    !SENTENCE_END.test(text) &&
    !LIST_ITEM.test(text)
  );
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

/** Markdown sections by `#` heading; plain text is one section (its headings are guessed later). */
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

/** Consecutive lines of a paragraph grouped by script; script-less lines join their neighbours. */
function scriptRuns(paragraph: string): { script: Script; lines: string[] }[] {
  const runs: { script: Script; lines: string[] }[] = [];
  for (const line of paragraph.split('\n')) {
    const script = scriptOf(line);
    const last = runs.at(-1);
    if (last && (script === null || last.script === null || last.script === script)) {
      last.lines.push(line);
      last.script ??= script;
    } else {
      runs.push({ script, lines: [line] });
    }
  }
  return runs;
}

/** A paragraph, or a whole FAQ pair: a `Q:` paragraph through the paragraph with its `A:` line. */
interface Block {
  text: string;
  faq: boolean;
}

/**
 * Splits a section body into paragraphs, joining each FAQ pair into one block. A question
 * without an answer before the next `Q:` stays an ordinary paragraph.
 */
function blocks(body: string): Block[] {
  const result: Block[] = [];
  // Paragraphs of an open question, still waiting for its `A:` line.
  let open: string[] = [];
  const releaseOpen = () => {
    result.push(...open.map((text) => ({ text, faq: false })));
    open = [];
  };
  for (const paragraph of nonEmpty(body.split(PARAGRAPH_BREAK))) {
    if (paragraph.startsWith(FAQ_QUESTION)) {
      releaseOpen();
      open = [paragraph];
    } else if (open.length > 0) {
      open.push(paragraph);
    } else {
      result.push({ text: paragraph, faq: false });
      continue;
    }
    if (FAQ_ANSWER.test(paragraph)) {
      result.push({ text: open.join('\n\n'), faq: true });
      open = [];
    }
  }
  releaseOpen();
  return result;
}

/**
 * Groups the paragraphs of a section body into topics. A new topic starts at a paragraph that
 * opens with a heading line, and wherever the script changes (an English section is never
 * packed with its Arabic translation, even inside one paragraph). A heading on its own
 * paragraph joins the paragraph after it. Fragments under `minChars` join the previous topic of
 * the same script rather than become a chunk of their own.
 *
 * An FAQ pair is always a topic of its own and is never split by script (DOC-29): the Latin
 * `Q:`/`A:` labels make `A: 300` look "Latin" next to an Arabic question, and splitting there
 * left two fragments too short to keep — an FAQ with no chunks at all.
 */
function topics(body: string, minChars: number): string[] {
  const result: Topic[] = [];
  for (const { text: paragraph, faq } of blocks(body)) {
    if (faq) {
      result.push({ script: scriptOf(paragraph), text: paragraph, headingOnly: false, faq });
      continue;
    }
    const titled = isTitleLine(paragraph.split('\n')[0] ?? '');
    for (const [i, run] of scriptRuns(paragraph).entries()) {
      const text = run.lines.join('\n').trim();
      const last = result.at(-1);
      const sameScript =
        last !== undefined &&
        (last.script === run.script || last.script === null || run.script === null);
      const headingOnly = i === 0 && titled && run.lines.length === 1;
      // Runs after the first differ in script from the run before them, so they never continue.
      const continues =
        last !== undefined && i === 0 && sameScript && (last.headingOnly || !titled);
      if (continues) {
        last.text = `${last.text}\n\n${text}`;
        last.script ??= run.script;
        // A heading takes the one paragraph after it, even a short one without a full stop
        // ("Opening hours" / "Saturday to Thursday 10 AM – 10 PM"); the next title starts anew.
        last.headingOnly = false;
      } else {
        result.push({ script: run.script, text, headingOnly, faq: false });
      }
    }
  }
  // A tiny trailing fragment joins the topic before it when both share a script.
  const merged: Topic[] = [];
  for (const topic of result) {
    const previous = merged.at(-1);
    if (
      previous &&
      !topic.faq &&
      topic.text.length < minChars &&
      (previous.script === topic.script || topic.script === null)
    ) {
      previous.text = `${previous.text}\n\n${topic.text}`;
    } else {
      merged.push(topic);
    }
  }
  return merged.map((topic) => topic.text);
}

/**
 * Splits `text` into topic-focused chunks (see the module comment for the sizes).
 *
 * Every heading (Markdown `#`, or a short title line opening a paragraph in plain text) and
 * every change between Arabic and Latin script starts a new chunk; a topic longer than a chunk
 * is split at paragraph, sentence and word borders with overlap. With `markdown`, each chunk is
 * also prefixed with its nearest heading, so a chunk cut from the middle of a section still
 * says what it is about.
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
    for (const topic of topics(body, minChars)) {
      for (const content of pack(split(topic, room), room, overlapChars)) {
        contents.push(`${prefix}${content}`);
      }
    }
  }

  // A tiny document is still worth one chunk. In a bigger one, a lone short line ("Page 2") is
  // noise, but a short heading with its text ("Location\nNasr City") is a real answer.
  const kept =
    contents.length <= 1
      ? contents
      : contents.filter((content) => content.length >= minChars || content.includes('\n'));
  // Non-empty text never ends with zero chunks (DOC-29): when every piece looked like noise
  // (e.g. "Hi" + "أهلًا"), the text is all the owner wrote, so it is kept whole.
  const whole = normalized.trim();
  if (kept.length === 0 && whole.length > 0) {
    kept.push(...pack(split(whole, maxChars), maxChars, overlapChars));
  }
  return kept.map((content, index) => ({ index, content, tokenCount: estimateTokens(content) }));
}
