import { describe, expect, it } from 'vitest';

import { ApiErrorSchema, ErrorCode } from './errors';

describe('ApiErrorSchema', () => {
  it('accepts the standard error envelope', () => {
    const body = { error: { code: ErrorCode.NOT_FOUND, message: 'Not found', requestId: 'abc' } };

    expect(ApiErrorSchema.parse(body)).toEqual(body);
  });

  it('accepts validation details', () => {
    const body = {
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid request',
        requestId: 'abc',
        details: [{ path: 'email', message: 'Invalid email' }],
      },
    };

    expect(ApiErrorSchema.safeParse(body).success).toBe(true);
  });

  it('rejects an envelope without a requestId', () => {
    expect(ApiErrorSchema.safeParse({ error: { code: 'X', message: 'm' } }).success).toBe(false);
  });

  it('rejects a bare error string', () => {
    expect(ApiErrorSchema.safeParse({ error: 'boom' }).success).toBe(false);
  });
});
