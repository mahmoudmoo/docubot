import { BadRequestException } from '@nestjs/common';

import { decodeCursor, encodeCursor } from './cursor';

describe('conversation cursor', () => {
  it('round-trips the sort key and is URL-safe', () => {
    const cursor = { lastMessageAt: new Date('2026-12-01T10:20:30.123Z'), id: 'abc123' };

    const encoded = encodeCursor(cursor);

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(encoded)).toEqual(cursor);
  });

  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['not base64 json', '!!!'],
    ['a json string', b64('x')],
    ['null', b64(null)],
    ['missing id', b64({ t: '2026-12-01T00:00:00.000Z' })],
    ['empty id', b64({ t: '2026-12-01T00:00:00.000Z', i: '' })],
    ['non-string time', b64({ t: 5, i: 'a' })],
    ['invalid date', b64({ t: 'nope', i: 'a' })],
  ])('rejects %s with 400', (_name, raw) => {
    expect(() => decodeCursor(raw)).toThrow(BadRequestException);
  });
});
