import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';

import { buildPinoParams } from './pino.config';
import { redactOptions } from './redact';

interface HttpOptions {
  level: string;
  redact: unknown;
  genReqId: (req: IncomingMessage) => string;
  autoLogging: { ignore: (req: IncomingMessage) => boolean };
}

function httpOptions(env: Parameters<typeof buildPinoParams>[0]): HttpOptions {
  const params: unknown = buildPinoParams(env).pinoHttp;
  return params as HttpOptions;
}

function incoming(props: { url?: string; id?: string }): IncomingMessage {
  return Object.assign(new IncomingMessage(new Socket()), props);
}

describe('buildPinoParams', () => {
  it('uses the configured level and redaction', () => {
    const options = httpOptions({ LOG_LEVEL: 'debug', NODE_ENV: 'development' });

    expect(options.level).toBe('debug');
    expect(options.redact).toBe(redactOptions);
  });

  it('is silent under test', () => {
    expect(httpOptions({ LOG_LEVEL: 'info', NODE_ENV: 'test' }).level).toBe('silent');
  });

  it('uses the request id assigned by the middleware', () => {
    const { genReqId } = httpOptions({ LOG_LEVEL: 'info', NODE_ENV: 'production' });

    expect(genReqId(incoming({ id: 'abc' }))).toBe('abc');
  });

  it('skips auto-logging for health probes only', () => {
    const { autoLogging } = httpOptions({ LOG_LEVEL: 'info', NODE_ENV: 'production' });

    expect(autoLogging.ignore(incoming({ url: '/health' }))).toBe(true);
    expect(autoLogging.ignore(incoming({ url: '/documents' }))).toBe(false);
  });
});
