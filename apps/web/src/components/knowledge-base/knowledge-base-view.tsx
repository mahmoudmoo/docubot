'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import type { Document } from '@docubot/shared';

import { AddTextCard } from './add-text-card';
import { DocumentUploader } from './document-uploader';
import { DocumentsTable } from './documents-table';
import { useDocumentActions } from './use-document-actions';
import { isolateDirection, useDocumentUpload } from './use-document-upload';
import { useDocuments } from './use-documents';

/** The Knowledge base page: header actions, uploads in flight, then the documents table. */
export function KnowledgeBaseView() {
  const t = useTranslations('kb');
  const upload = useDocumentUpload();
  const documents = useDocuments();
  const actions = useDocumentActions();
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null);
  const [confirmReindexAll, setConfirmReindexAll] = useState(false);
  const isEmpty = documents.data?.length === 0;
  const ready = documents.data?.filter(({ status }) => status === 'READY') ?? [];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {ready.length > 0 ? (
            <Button
              variant="ghost"
              loading={actions.reindexAll.isPending}
              onClick={() => {
                setConfirmReindexAll(true);
              }}
            >
              {t('reindexAll')}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            aria-expanded={adding}
            onClick={() => {
              setAdding((open) => !open);
            }}
          >
            {t('addText')}
          </Button>
          <Button onClick={upload.openPicker}>{t('upload')}</Button>
        </div>
      </header>

      {adding ? (
        <AddTextCard
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}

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
        <DocumentsTable
          documents={documents.data}
          onReindex={(document) => {
            actions.reindex.mutate(document);
          }}
          onDelete={setPendingDelete}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t('actions.confirmTitle')}
        description={t('actions.confirmDescription', {
          name: isolateDirection(pendingDelete?.name ?? ''),
        })}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        destructive
        onConfirm={() => {
          if (pendingDelete) actions.remove.mutate(pendingDelete);
          setPendingDelete(null);
        }}
      />
      <ConfirmDialog
        open={confirmReindexAll}
        onOpenChange={setConfirmReindexAll}
        title={t('actions.reindexAllTitle')}
        description={t('actions.reindexAllDescription', { count: ready.length })}
        confirmLabel={t('reindexAll')}
        cancelLabel={t('actions.cancel')}
        onConfirm={() => {
          actions.reindexAll.mutate(ready);
          setConfirmReindexAll(false);
        }}
      />
    </div>
  );
}
