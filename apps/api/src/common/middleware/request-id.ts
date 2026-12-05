import { randomUUID } from 'node:crypto';

import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Gives every request a correlation id (`req.id`), echoed in the
 * `x-request-id` response header, the logs and error bodies.
 *
 * An incoming id (e.g. from a load balancer) is reused only if it is a UUID.
 * Threat: a free-form client value would let an attacker forge or inject
 * content into log lines and error responses.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const id = incoming !== undefined && UUID_PATTERN.test(incoming) ? incoming : randomUUID();
  req.id = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}

/** Reads the id assigned by {@link requestIdMiddleware}, if it ran. */
export function getRequestId(req: { id?: unknown }): string {
  return typeof req.id === 'string' ? req.id : 'unknown';
}
