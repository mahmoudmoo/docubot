import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { serverErrorKey } from './server-error';

describe('serverErrorKey', () => {
  it.each([
    [new ApiRequestError(429, 'RATE_LIMITED', ''), 'tooManyAttempts'],
    [new ApiRequestError(409, 'CONFLICT', ''), 'emailTaken'],
    [new ApiRequestError(401, 'INVALID_CREDENTIALS', ''), 'invalidCredentials'],
    [new ApiRequestError(401, 'UNAUTHORIZED', ''), 'generic'],
    [new ApiRequestError(500, 'INTERNAL_ERROR', ''), 'generic'],
    [new TypeError('fetch failed'), 'generic'],
  ])('maps %o to %s', (error, key) => {
    expect(serverErrorKey(error)).toBe(key);
  });
});
