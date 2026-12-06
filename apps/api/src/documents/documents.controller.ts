import { Controller, Get, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type Document,
  DocumentListSchema,
  MAX_FILES_PER_UPLOAD,
} from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from './documents.service';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto';
import { DocumentUploadInterceptor, UPLOAD_FIELD } from './upload/document-upload.interceptor';

import type { AuthPrincipal } from '../auth/token.service';

const LIST_DOC = {
  schema: z.toJSONSchema(DocumentListSchema, { io: 'output' }) as Record<string, unknown>,
};

/**
 * Knowledge-base documents of the current workspace. HTTP only: the tenant comes from the
 * verified token and every rule lives in `DocumentsService`. Authenticated by the global
 * `JwtAuthGuard`; the upload passes the global `OriginGuard` (CSRF).
 */
@ApiTags('documents')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post()
  @UseInterceptors(DocumentUploadInterceptor)
  @ApiOperation({ summary: `Upload 1-${MAX_FILES_PER_UPLOAD} PDF, DOCX, TXT or MD files` })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        [UPLOAD_FIELD]: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiCreatedResponse(LIST_DOC)
  upload(
    @CurrentUser() principal: AuthPrincipal,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ): Promise<Document[]> {
    return this.documents.upload(principal.workspaceId, files ?? []);
  }

  @Get()
  @ApiOperation({ summary: 'Documents of the workspace, newest first' })
  @ApiOkResponse(LIST_DOC)
  list(
    @CurrentUser() principal: AuthPrincipal,
    @Query() query: ListDocumentsQueryDto,
  ): Promise<Document[]> {
    return this.documents.list(principal.workspaceId, query);
  }
}
