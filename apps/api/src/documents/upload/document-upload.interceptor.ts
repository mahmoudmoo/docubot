import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  type HttpException,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import multer, { MulterError } from 'multer';

import { ErrorCode, MAX_DOCUMENT_BYTES, MAX_FILES_PER_UPLOAD } from '@docubot/shared';

import type { Request, RequestHandler, Response } from 'express';
import type { Observable } from 'rxjs';

/** Multipart field that carries the files. */
export const UPLOAD_FIELD = 'files';

/** Maps Multer's limit errors to the API's stable error codes. */
export function toUploadException(error: unknown): HttpException {
  if (error instanceof MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new PayloadTooLargeException({
        code: ErrorCode.FILE_TOO_LARGE,
        message: `Each file must be at most ${MAX_DOCUMENT_BYTES / 1024 / 1024} MB`,
      });
    }
    if (
      error.code === 'LIMIT_FILE_COUNT' ||
      (error.code === 'LIMIT_UNEXPECTED_FILE' && error.field === UPLOAD_FIELD)
    ) {
      return new BadRequestException({
        code: ErrorCode.TOO_MANY_FILES,
        message: `Upload at most ${MAX_FILES_PER_UPLOAD} files at a time`,
      });
    }
    return new BadRequestException({
      code: ErrorCode.VALIDATION_ERROR,
      message: `Send the files in the multipart field "${UPLOAD_FIELD}" and nothing else`,
    });
  }
  return new BadRequestException({
    code: ErrorCode.BAD_REQUEST,
    message: 'Malformed multipart body',
  });
}

/**
 * Parses `multipart/form-data` uploads for `POST /documents`.
 *
 * Threats addressed here, before any of our code touches the bytes:
 * - Disk exhaustion / leftover originals: memory storage only. Nothing is written to disk (the
 *   serverless file system is ephemeral anyway) and the buffers die with the request.
 * - Memory exhaustion: Multer aborts the stream as soon as a file passes `MAX_DOCUMENT_BYTES`
 *   or the request carries more than `MAX_FILES_PER_UPLOAD` files, and no other fields are
 *   accepted, so one request can never buffer more than files × limit.
 *
 * Built on Multer directly (not Nest's `FilesInterceptor`) to answer with our own error codes.
 */
@Injectable()
export class DocumentUploadInterceptor implements NestInterceptor {
  private readonly parse: RequestHandler = multer({
    storage: multer.memoryStorage(),
    // Busboy reads file names as latin1 by default, which garbles Arabic names.
    defParamCharset: 'utf8',
    limits: {
      fileSize: MAX_DOCUMENT_BYTES,
      files: MAX_FILES_PER_UPLOAD,
      fields: 0,
    },
  }).array(UPLOAD_FIELD, MAX_FILES_PER_UPLOAD);

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    await new Promise<void>((resolve, reject) => {
      this.parse(req, res, (error?: unknown) => {
        if (error) {
          reject(toUploadException(error));
        } else {
          resolve();
        }
      });
    });
    return next.handle();
  }
}
