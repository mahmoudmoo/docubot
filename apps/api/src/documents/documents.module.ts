import { Module } from '@nestjs/common';

import { DocumentsController } from './documents.controller';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService } from './documents.service';
import { TextExtractor } from './extraction/text-extractor';
import { IngestionPublisher } from './ingestion/ingestion.publisher';
import { DocumentUploadInterceptor } from './upload/document-upload.interceptor';

@Module({
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    DocumentsRepository,
    TextExtractor,
    IngestionPublisher,
    DocumentUploadInterceptor,
  ],
})
export class DocumentsModule {}
