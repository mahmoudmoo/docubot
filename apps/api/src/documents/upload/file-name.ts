import { DOCUMENT_NAME_MAX_LENGTH } from '@docubot/shared';

const FALLBACK_NAME = 'document';

/**
 * Makes a client-supplied file name safe to store and display.
 *
 * Threat: the name is attacker-controlled. Path segments (`../../etc/passwd`,
 * `C:\\fakepath\\x.pdf`) are dropped, control and bidi-override characters (which can disguise
 * `exe.pdf` as `fdp.exe` in a UI) are removed, and the length is capped while keeping the
 * extension. The result is only ever stored and rendered as text, never used as a path.
 */
export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? '';
  const cleaned = base
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- stripping control characters is the point.
    .replace(/[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  const name = cleaned === '' ? FALLBACK_NAME : cleaned;
  if (name.length <= DOCUMENT_NAME_MAX_LENGTH) {
    return name;
  }
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : '';
  return name.slice(0, DOCUMENT_NAME_MAX_LENGTH - extension.length).trimEnd() + extension;
}

/**
 * Returns `name`, or `name (2)`, `name (3)`... (before the extension) so it differs from every
 * name in `taken` (case-insensitive). Adds the chosen name to `taken`, so a batch of uploads with
 * the same name also gets distinct names. Pass `hasExtension: false` for titles (typed-in text),
 * where a dot is punctuation and not an extension.
 */
export function uniqueFileName(
  name: string,
  taken: Set<string>,
  options: { hasExtension?: boolean } = {},
): string {
  const dot = options.hasExtension === false ? -1 : name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';

  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
    const suffix = ` (${n})`;
    const room = DOCUMENT_NAME_MAX_LENGTH - suffix.length - extension.length;
    candidate = `${stem.slice(0, room)}${suffix}${extension}`;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}
