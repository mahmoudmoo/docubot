import { Writable } from 'node:stream';

import pino from 'pino';

import { REDACTED, redactOptions } from './redact';

function captureLogger(): { logger: pino.Logger; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = pino({ redact: redactOptions }, stream);
  return {
    logger,
    lines: () => chunks.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('log redaction', () => {
  it('redacts credentials from request and response headers', () => {
    const { logger, lines } = captureLogger();

    logger.info({
      req: { headers: { authorization: 'Bearer abc.def', cookie: 'sid=secret', host: 'api' } },
      res: { headers: { 'set-cookie': 'sid=secret' } },
    });

    expect(lines()[0]).toMatchObject({
      req: { headers: { authorization: REDACTED, cookie: REDACTED, host: 'api' } },
      res: { headers: { 'set-cookie': REDACTED } },
    });
  });

  it('redacts email and password at the top level and when nested', () => {
    const { logger, lines } = captureLogger();

    logger.info({
      email: 'owner@example.com',
      password: 'hunter2',
      body: { email: 'owner@example.com', password: 'hunter2' },
      payload: { user: { email: 'owner@example.com', password: 'hunter2', name: 'Mona' } },
    });

    const line = lines()[0];
    expect(line).toMatchObject({
      email: REDACTED,
      password: REDACTED,
      body: { email: REDACTED, password: REDACTED },
      payload: { user: { email: REDACTED, password: REDACTED, name: 'Mona' } },
    });
    expect(JSON.stringify(line)).not.toMatch(/hunter2|owner@example\.com/);
  });
});
