import { type HttpException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { MulterError } from 'multer';
import { of } from 'rxjs';

import { DocumentUploadInterceptor, toUploadException } from './document-upload.interceptor';

import type { RequestHandler } from 'express';

const codeOf = (error: HttpException) => (error.getResponse() as { code: string }).code;

describe('toUploadException', () => {
  it.each([
    [new MulterError('LIMIT_FILE_SIZE', 'files'), 413, 'FILE_TOO_LARGE'],
    [new MulterError('LIMIT_FILE_COUNT'), 400, 'TOO_MANY_FILES'],
    [new MulterError('LIMIT_UNEXPECTED_FILE', 'files'), 400, 'TOO_MANY_FILES'],
    [new MulterError('LIMIT_UNEXPECTED_FILE', 'avatar'), 400, 'VALIDATION_ERROR'],
    [new MulterError('LIMIT_FIELD_COUNT'), 400, 'VALIDATION_ERROR'],
    [new Error('Unexpected end of form'), 400, 'BAD_REQUEST'],
  ])('%s -> %i %s', (error, status, code) => {
    const exception = toUploadException(error);
    expect(exception.getStatus()).toBe(status);
    expect(codeOf(exception)).toBe(code);
  });
});

describe('DocumentUploadInterceptor', () => {
  const context = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ExecutionContext;
  const next: CallHandler = { handle: () => of('handled') };

  function withParser(parse: RequestHandler): DocumentUploadInterceptor {
    const interceptor = new DocumentUploadInterceptor();
    Object.assign(interceptor, { parse });
    return interceptor;
  }

  it('continues to the handler once the body is parsed', async () => {
    const interceptor = withParser((_req, _res, done) => {
      done();
    });
    const result = await interceptor.intercept(context, next);
    result.subscribe((value) => {
      expect(value).toBe('handled');
    });
  });

  it('rejects with the mapped exception when Multer fails', async () => {
    const interceptor = withParser((_req, _res, done) => {
      done(new MulterError('LIMIT_FILE_SIZE', 'files'));
    });
    await expect(interceptor.intercept(context, next)).rejects.toMatchObject({
      status: 413,
    });
  });
});
