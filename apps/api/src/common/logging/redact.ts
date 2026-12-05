/**
 * Paths pino replaces with `[Redacted]` before a log line is written.
 *
 * Threat: logs are shipped to third-party log storage and read by more people
 * than the database. Credentials (auth headers, cookies, passwords) and PII
 * (emails) must never reach them — Engineering Standards §10.
 */
const SENSITIVE_KEYS = ['email', 'password', 'authorization', 'cookie', 'set-cookie'] as const;

export const REDACTED = '[Redacted]';

export const REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS.flatMap((key) => {
    const k = key.includes('-') ? `["${key}"]` : key;
    const dot = key.includes('-') ? '' : '.';
    return [k, `*${dot}${k}`, `*.*${dot}${k}`];
  }),
];

export const redactOptions = { paths: REDACT_PATHS, censor: REDACTED } as const;
