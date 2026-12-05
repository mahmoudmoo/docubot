import {
  type ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { ApiErrorSchema } from '@docubot/shared';

import { AllExceptionsFilter } from './all-exceptions.filter';

function invoke(
  exception: unknown,
  req: { id?: string } = { id: 'req-1' },
): { status: number | undefined; body: unknown } {
  const json = jest.fn<undefined, [unknown]>();
  const status = jest.fn<{ json: typeof json }, [number]>().mockReturnValue({ json });
  const fakeHost: unknown = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ status }) }),
  };

  new AllExceptionsFilter().catch(exception, fakeHost as ArgumentsHost);

  return { status: status.mock.calls[0]?.[0], body: json.mock.calls[0]?.[0] };
}

describe('AllExceptionsFilter', () => {
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const cases: [string, () => HttpException, number, string][] = [
    ['BadRequestException', () => new BadRequestException('bad'), 400, 'BAD_REQUEST'],
    ['UnauthorizedException', () => new UnauthorizedException(), 401, 'UNAUTHORIZED'],
    ['ForbiddenException', () => new ForbiddenException(), 403, 'FORBIDDEN'],
    ['NotFoundException', () => new NotFoundException('Bot not found'), 404, 'NOT_FOUND'],
    ['ConflictException', () => new ConflictException(), 409, 'CONFLICT'],
    [
      '429',
      () => new HttpException('slow down', HttpStatus.TOO_MANY_REQUESTS),
      429,
      'RATE_LIMITED',
    ],
    [
      'an unmapped 4xx',
      () => new HttpException('teapot', HttpStatus.I_AM_A_TEAPOT),
      418,
      'BAD_REQUEST',
    ],
  ];

  it.each(cases)('maps %s to %i with code %s', (_label, makeException, expectedStatus, code) => {
    const { status, body } = invoke(makeException());

    expect(status).toBe(expectedStatus);
    expect(ApiErrorSchema.parse(body).error).toMatchObject({ code, requestId: 'req-1' });
  });

  it('keeps the exception message for client errors', () => {
    const { body } = invoke(new NotFoundException('Bot not found'));

    expect(body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Bot not found', requestId: 'req-1' },
    });
  });

  it('passes through a custom code, message and details', () => {
    const details = [{ path: 'email', message: 'Invalid email' }];
    const { body } = invoke(
      new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid request', details }),
    );

    expect(body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', requestId: 'req-1', details },
    });
  });

  it('hides internals of unknown errors behind a generic 500 and logs them', () => {
    const error = new Error('connect ECONNREFUSED 10.0.0.5:5432');
    const { status, body } = invoke(error);

    expect(status).toBe(500);
    expect(ApiErrorSchema.parse(body).error).toMatchObject({
      code: 'INTERNAL_ERROR',
      requestId: 'req-1',
    });
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
    expect(logError).toHaveBeenCalledWith({ err: error, requestId: 'req-1' }, 'Unhandled error');
  });

  it('treats 5xx HttpExceptions as internal errors', () => {
    const { status, body } = invoke(new HttpException('db down', HttpStatus.SERVICE_UNAVAILABLE));

    expect(status).toBe(503);
    expect(JSON.stringify(body)).not.toContain('db down');
  });

  it('falls back to "unknown" when no request id was assigned', () => {
    const { body } = invoke(new NotFoundException(), {});

    expect(ApiErrorSchema.parse(body).error.requestId).toBe('unknown');
  });
});
