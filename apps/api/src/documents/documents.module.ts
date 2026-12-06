import { Module } from '@nestjs/common';

import { IngestionModule } from '../ingestion/ingestion.module';
import { DocumentsController } from './documents.controller';
import { DocumentsRepository } from './documents.repository';
import { DocumentsService } from './documents.service';
import { TextExtractor } from './extraction/text-extractor';
import { DocumentUploadInterceptor } from './upload/document-upload.interceptor';

@Module({
  imports: [IngestionModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, DocumentsRepository, TextExtractor, DocumentUploadInterceptor],
})
export class DocumentsModule {}
