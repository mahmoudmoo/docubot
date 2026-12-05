import { getRequestId } from '../middleware/request-id';
import { redactOptions } from './redact';

import type { Env } from '../../config/env.schema';
import type { Params } from 'nestjs-pino';

/**
 * Structured JSON logging (pino) with PII redaction and the request id as
 * `req.id`. Pretty-printing is deliberately not used: the same JSON format in
 * every environment keeps logs machine-parsable.
 */
export function buildPinoParams(env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>): Params {
  return {
    pinoHttp: {
      level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
      redact: redactOptions,
      genReqId: (req) => getRequestId(req),
      autoLogging: { ignore: (req) => req.url === '/health' },
    },
  };
}
