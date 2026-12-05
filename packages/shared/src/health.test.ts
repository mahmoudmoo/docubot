import { describe, expect, it } from 'vitest';

import { HealthResponseSchema, ReadinessResponseSchema } from './health';

describe('HealthResponseSchema', () => {
  it('accepts a valid health payload', () => {
    const payload = { status: 'ok', version: '0.1.0', uptime: 12.5 };

    expect(HealthResponseSchema.parse(payload)).toEqual(payload);
  });

  it('strips unknown keys', () => {
    const parsed = HealthResponseSchema.parse({
      status: 'ok',
      version: '1.0.0',
      uptime: 0,
      db: 'up',
    });

    expect(parsed).not.toHaveProperty('db');
  });

  it.each([
    ['a status other than ok', { status: 'degraded', version: '1.0.0', uptime: 1 }],
    ['a negative uptime', { status: 'ok', version: '1.0.0', uptime: -1 }],
    ['an empty version', { status: 'ok', version: '', uptime: 1 }],
    ['a missing uptime', { status: 'ok', version: '1.0.0' }],
    ['a non-object', 'ok'],
  ])('rejects %s', (_label, payload) => {
    expect(HealthResponseSchema.safeParse(payload).success).toBe(false);
  });
});

describe('ReadinessResponseSchema', () => {
  it('accepts a ready payload', () => {
    expect(ReadinessResponseSchema.parse({ status: 'ok', database: 'ok' })).toEqual({
      status: 'ok',
      database: 'ok',
    });
  });

  it('rejects a database status other than ok', () => {
    expect(ReadinessResponseSchema.safeParse({ status: 'ok', database: 'down' }).success).toBe(
      false,
    );
  });
});
