import { getRequestId, REQUEST_ID_HEADER, requestIdMiddleware } from './request-id';

import type { NextFunction, Request, Response } from 'express';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function run(headerValue?: string): { req: Request; setHeader: jest.Mock; next: jest.Mock } {
  const fake: unknown = {
    header: (name: string) => (name === REQUEST_ID_HEADER ? headerValue : undefined),
  };
  const req = fake as Request;
  const setHeader = jest.fn();
  const next = jest.fn();
  const res: unknown = { setHeader };
  requestIdMiddleware(req, res as Response, next as NextFunction);
  return { req, setHeader, next };
}

describe('requestIdMiddleware', () => {
  it('generates a UUID when none is supplied', () => {
    const { req, setHeader, next } = run();

    expect(req.id).toMatch(UUID);
    expect(setHeader).toHaveBeenCalledWith(REQUEST_ID_HEADER, req.id);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('keeps a well-formed incoming UUID', () => {
    const incoming = '3f2c1d0e-5b6a-4c7d-8e9f-0a1b2c3d4e5f';

    expect(run(incoming).req.id).toBe(incoming);
  });

  it.each([
    ['free text', 'hello\n{"level":60}'],
    ['an over-long value', 'a'.repeat(500)],
    // Node joins repeated headers with ", ".
    ['a repeated header', '3f2c1d0e-5b6a-4c7d-8e9f-0a1b2c3d4e5f, x'],
  ])('replaces %s with a fresh UUID', (_label, value) => {
    const { req } = run(value);

    expect(req.id).toMatch(UUID);
    expect(req.id).not.toBe(value);
  });
});

describe('getRequestId', () => {
  it('returns the assigned id', () => {
    expect(getRequestId({ id: 'abc' })).toBe('abc');
  });

  it('falls back to "unknown" when the middleware did not run', () => {
    expect(getRequestId({})).toBe('unknown');
  });
});
