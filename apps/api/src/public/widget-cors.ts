import { json, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { WIDGET_MAX_BODY_BYTES, WidgetErrorCode } from '@docubot/shared';

import { getRequestId } from '../common/middleware/request-id';

import type { WidgetBot } from './public.repository';

/** Path prefix of the public widget API (cross-origin, cookie-less). */
export const WIDGET_PATH_PREFIX = '/public/';

/** Request after `BotOriginGuard` resolved the bot behind the public key. */
export interface WidgetRequest extends Request {
  widgetBot?: WidgetBot;
}

/** The parts of an Express response the CORS helpers use. */
export type CorsResponse = Pick<Response, 'setHeader' | 'vary'>;

/** Whether a request targets the public widget API (the dashboard CORS policy skips it). */
export function isWidgetPath(path: string): boolean {
  return path.startsWith(WIDGET_PATH_PREFIX);
}

/**
 * CORS headers of an allowed widget request: echo the one checked origin — never `*` — and
 * never `Access-Control-Allow-Credentials`, so the browser sends no cookies and exposes no
 * cookie-authenticated data to the customer site. `Retry-After` is exposed so the widget can
 * tell the visitor when to try again after a 429.
 */
export function setWidgetCorsHeaders(res: CorsResponse, origin: string): void {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
}

/** Extra headers of a successful preflight (`OPTIONS`). Cached by the browser for 10 minutes. */
export function setWidgetPreflightHeaders(res: CorsResponse): void {
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
}

const parseSmallJson: RequestHandler = json({ limit: WIDGET_MAX_BODY_BYTES });

/**
 * JSON body parser for the widget API with an 8 KB cap (a question is at most 1 000 characters,
 * so anything bigger is abuse). Runs before Nest's own 100 KB parser, which then skips the
 * already-parsed body. An oversized body gets the standard error envelope with status 413.
 */
export function widgetBodyParser(req: Request, res: Response, next: NextFunction): void {
  parseSmallJson(req, res, (error?: unknown) => {
    if (isTooLarge(error)) {
      res.status(413).json({
        error: {
          code: WidgetErrorCode.PAYLOAD_TOO_LARGE,
          message: `Request body must be at most ${WIDGET_MAX_BODY_BYTES} bytes`,
          requestId: getRequestId(req),
        },
      });
      return;
    }
    next(error);
  });
}

function isTooLarge(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { type?: unknown }).type === 'entity.too.large'
  );
}
