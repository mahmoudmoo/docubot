/**
 * Bidi isolation helpers for text-only rendering of mixed-direction strings.
 *
 * Why: in an RTL paragraph, digits and Latin text are LTR "runs" separated by neutral characters
 * (spaces, `.`, `:`). The Unicode bidi algorithm lets neutrals take the paragraph direction, so
 * "0100 000 0000." is split, reordered and its trailing period jumps to the start. Wrapping each
 * LTR run in LRI ... PDI isolates it. These are plain characters, so output stays text-only:
 * callers keep using `textContent` / React text children, never HTML.
 *
 * Built with `fromCharCode` so no invisible bidi control characters live in the source file.
 */
const LRI = String.fromCharCode(0x2066); // LEFT-TO-RIGHT ISOLATE
const FSI = String.fromCharCode(0x2068); // FIRST STRONG ISOLATE
const PDI = String.fromCharCode(0x2069); // POP DIRECTIONAL ISOLATE

const RTL_CHARS = /[֐-ࣿיִ-﷿ﹰ-﻾]/;
/**
 * A run starts and ends with a Latin letter or digit and may contain connectors typical of phone
 * numbers, prices, emails and URLs. Trailing punctuation (e.g. a sentence-ending period) is left
 * outside the isolate so it stays at the logical end of the sentence.
 */
// eslint-disable-next-line security/detect-unsafe-regex -- separators and alnum are disjoint classes, so no backtracking blow-up
const LTR_RUN = /[A-Za-z0-9]+(?:[ +\-_.,@:/#%]+[A-Za-z0-9]+)*%?/g;

/** Wraps digit/Latin runs of RTL text in LRI/PDI so they read in order. Non-RTL text is untouched. */
export function isolateLtrRuns(text: string): string {
  if (!RTL_CHARS.test(text)) return text;
  return text.replace(LTR_RUN, (run) => `${LRI}${run}${PDI}`);
}

/** Isolates an interpolated value (e.g. a workspace name) so its direction cannot leak outward. */
export function isolateInline(value: string): string {
  return `${FSI}${value}${PDI}`;
}
