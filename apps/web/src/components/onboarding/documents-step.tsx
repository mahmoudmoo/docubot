'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { DocumentStatusBadge } from '@/components/knowledge-base/document-status-badge';
import { DocumentUploader } from '@/components/knowledge-base/document-uploader';
import {
  MAX_DOCUMENT_MB,
  useDocumentUpload,
} from '@/components/knowledge-base/use-document-upload';
import { useDocuments } from '@/components/knowledge-base/use-documents';

import type { StepProps } from './steps';

/**
 * Step 2: the same uploader as the Knowledge base page plus a compact list (name + status).
 * Continue needs at least one document; "Skip for now" moves on without any.
 */
export function DocumentsStep({ formId, onContinue, setCanContinue }: StepProps) {
  const t = useTranslations('onboarding.documents');
  const upload = useDocumentUpload();
  const documents = useDocuments();
  const count = documents.data?.length ?? 0;

  useEffect(() => {
    setCanContinue(count > 0);
  }, [count, setCanContinue]);

  return (
    <form
      id={formId}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onContinue();
      }}
    >
      <p className="text-muted-foreground -mt-2 text-sm">
        {t('intro', { maxMb: MAX_DOCUMENT_MB })}
      </p>
      {/* The intro above already states the accepted types and size limit. */}
      <DocumentUploader upload={upload} showHint={false} />
      {count > 0 ? (
        <ul aria-label={t('listLabel')} className="flex flex-col gap-2">
          {documents.data?.map((document) => (
            <li
              key={document.id}
              className="border-border flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
            >
              <span className="truncate">{document.name}</span>
              <DocumentStatusBadge document={document} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          className="text-primary focus-visible:ring-ring rounded text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
          onClick={() => void onContinue()}
        >
          {t('skip')}
        </button>
      </div>
    </form>
  );
}
