import { type CreateTextDocument, DOCUMENT_NAME_MAX_LENGTH } from '@docubot/shared';

import type { NewDocument } from './documents.repository';

/** Control and format characters (incl. bidi overrides) never belong in a display name. */
const UNSAFE = /[\p{Cc}\p{Cf}]/gu;

/** Single-line, bounded display name. Unlike a file name, `/` and `.` are ordinary here. */
function displayName(raw: string): string {
  const name = raw.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  return name.length <= DOCUMENT_NAME_MAX_LENGTH
    ? name
    : `${name.slice(0, DOCUMENT_NAME_MAX_LENGTH - 1).trimEnd()}…`;
}

/**
 * Turns a typed-in entry into a document to store.
 *
 * An FAQ is stored as `Q: …\nA: …` so the chunk embeds the question's own wording, which is what
 * a customer's question is later matched against. Free text is stored as written.
 */
export function buildTextDocument(entry: CreateTextDocument): NewDocument {
  const content = 'question' in entry ? `Q: ${entry.question}\nA: ${entry.answer}` : entry.text;
  const name = 'question' in entry ? `FAQ: ${entry.question}` : entry.title;
  return {
    name: displayName(name),
    type: 'TEXT',
    status: 'PROCESSING',
    content,
    sizeBytes: Buffer.byteLength(content, 'utf8'),
    error: null,
  };
}
