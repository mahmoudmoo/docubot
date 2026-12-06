import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type Document,
  DocumentListSchema,
  DocumentSchema,
  MAX_FILES_PER_UPLOAD,
} from '@docubot/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from './documents.service';
import { CreateTextDocumentDto, validBody } from './dto/create-text-document.dto';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto';
import { DocumentUploadInterceptor, UPLOAD_FIELD } from './upload/document-upload.interceptor';

import type { AuthPrincipal } from '../auth/token.service';

const LIST_DOC = {
  schema: z.toJSONSchema(DocumentListSchema, { io: 'output' }) as Record<string, unknown>,
};

const ONE_DOC = {
  schema: z.toJSONSchema(DocumentSchema, { io: 'output' }) as Record<string, unknown>,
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

  @Post('text')
  @ApiOperation({ summary: 'Add an FAQ (question + answer) or a titled free text' })
  @ApiCreatedResponse(ONE_DOC)
  createText(
    @CurrentUser() principal: AuthPrincipal,
    @Body() body: CreateTextDocumentDto,
  ): Promise<Document> {
    return this.documents.createText(principal.workspaceId, validBody(body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a source and its chunks' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Not in this workspace' })
  remove(@CurrentUser() principal: AuthPrincipal, @Param('id') id: string): Promise<void> {
    return this.documents.remove(principal.workspaceId, id);
  }

  @Post('reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Process every ready source again (e.g. after a chunking change)' })
  @ApiAcceptedResponse({ ...LIST_DOC, description: 'The sources queued again' })
  reindexAll(@CurrentUser() principal: AuthPrincipal): Promise<Document[]> {
    return this.documents.reindexAll(principal.workspaceId);
  }

  @Post(':id/reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Process a source again' })
  @ApiAcceptedResponse(ONE_DOC)
  @ApiNotFoundResponse({ description: 'Not in this workspace' })
  @ApiConflictResponse({ description: 'Already processing' })
  reindex(@CurrentUser() principal: AuthPrincipal, @Param('id') id: string): Promise<Document> {
    return this.documents.reindex(principal.workspaceId, id);
  }
}
