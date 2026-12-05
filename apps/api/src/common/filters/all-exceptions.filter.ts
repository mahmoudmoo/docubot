import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import { ErrorCode, type ApiError } from '@docubot/shared';

import { getRequestId } from '../middleware/request-id';

import type { Request, Response } from 'express';

const STATUS_TO_CODE = new Map<number, string>([
  [HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST],
  [HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED],
  [HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN],
  [HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND],
  [HttpStatus.CONFLICT, ErrorCode.CONFLICT],
  [HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED],
]);

const GENERIC_MESSAGE = 'Something went wrong. Please try again later.';

interface ErrorBodyOverrides {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Turns every thrown error into the `{ error: { code, message, requestId } }`
 * envelope (see `ApiErrorSchema`).
 *
 * Threat: leaking stack traces or driver messages tells an attacker about
 * internals. 5xx responses therefore always carry a generic message; the real
 * error is only logged server-side, correlated by `requestId`.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const requestId = getRequestId(http.getRequest<Request>());
    const res = http.getResponse<Response>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = this.toBody(exception, status, requestId);

    if (status >= 500) {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    }

    res.status(status).json(body);
  }

  private toBody(exception: unknown, status: number, requestId: string): ApiError {
    if (status >= 500 || !(exception instanceof HttpException)) {
      return { error: { code: ErrorCode.INTERNAL_ERROR, message: GENERIC_MESSAGE, requestId } };
    }

    const response = exception.getResponse();
    const overrides: ErrorBodyOverrides = isRecord(response) ? response : {};
    const code =
      typeof overrides.code === 'string'
        ? overrides.code
        : (STATUS_TO_CODE.get(status) ?? ErrorCode.BAD_REQUEST);
    const message = typeof overrides.message === 'string' ? overrides.message : exception.message;

    const error: ApiError['error'] = { code, message, requestId };
    if (Array.isArray(overrides.details)) {
      error.details = overrides.details as NonNullable<ApiError['error']['details']>;
    }
    return { error };
  }
}
