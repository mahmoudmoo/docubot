'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';

import { DocumentUploader } from './document-uploader';
import { DocumentsTable } from './documents-table';
import { useDocumentUpload } from './use-document-upload';
import { useDocuments } from './use-documents';

/** The Knowledge base page: header actions, uploads in flight, then the documents table. */
export function KnowledgeBaseView() {
  const t = useTranslations('kb');
  const upload = useDocumentUpload();
  const documents = useDocuments();
  const isEmpty = documents.data?.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Pasted text and FAQs arrive with DOC-12. */}
          <Button variant="secondary" disabled>
            {t('addText')}
          </Button>
          <Button onClick={upload.openPicker}>{t('upload')}</Button>
        </div>
      </header>

      <DocumentUploader
        upload={upload}
        showDropzone={isEmpty}
        emptyMessage={isEmpty ? t('empty') : undefined}
      />

      {documents.isPending ? (
        <div className="flex flex-col gap-2" role="status" aria-label={t('loading')}>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : documents.isError ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void documents.refetch()}
        />
      ) : documents.data.length > 0 ? (
        <DocumentsTable documents={documents.data} />
      ) : null}
    </div>
  );
}
