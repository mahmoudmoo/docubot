import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Sample uploads (generated once: PDFs printed by Chromium, the DOCX by the `docx` package).
 * `arabic.pdf` is a right-to-left page whose glyphs pdf.js reports one by one, the hard case for
 * extraction; `scanned.pdf` has no text layer.
 */
export type DocumentFixture =
  | 'english.pdf'
  | 'arabic.pdf'
  | 'scanned.pdf'
  | 'booking-policy.docx'
  | 'faq.txt'
  | 'clinic-locations.md';

const DIRECTORY = join(__dirname, 'documents');

export function documentFixture(name: DocumentFixture): Buffer {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a closed set of fixture names.
  return readFileSync(join(DIRECTORY, name));
}
