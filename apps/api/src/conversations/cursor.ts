import { BadRequestException } from '@nestjs/common';

import { ErrorCode } from '@docubot/shared';

/** Position after which the next page starts: the last row's sort key `(lastMessageAt, id)`. */
export interface ConversationCursor {
  lastMessageAt: Date;
  id: string;
}

/** Opaque, URL-safe cursor. Clients must not parse it; it carries no tenant data. */
export function encodeCursor(cursor: ConversationCursor): string {
  const json = JSON.stringify({ t: cursor.lastMessageAt.toISOString(), i: cursor.id });
  return Buffer.from(json, 'utf8').toString('base64url');
}

function invalid(): BadRequestException {
  return new BadRequestException({ code: ErrorCode.BAD_REQUEST, message: 'Invalid cursor' });
}

/**
 * Parses a cursor from the query string. It is user input, so anything malformed is a 400 —
 * never an exception from `JSON.parse` or an invalid `Date` reaching the database.
 */
export function decodeCursor(raw: string): ConversationCursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (typeof value !== 'object' || value === null) {
    throw invalid();
  }
  const { t, i } = value as { t?: unknown; i?: unknown };
  if (typeof t !== 'string' || typeof i !== 'string' || i.length === 0 || i.length > 64) {
    throw invalid();
  }
  const lastMessageAt = new Date(t);
  if (Number.isNaN(lastMessageAt.getTime())) {
    throw invalid();
  }
  return { lastMessageAt, id: i };
}
