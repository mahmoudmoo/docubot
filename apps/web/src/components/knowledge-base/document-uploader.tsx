'use client';

import { Inbox, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type KeyboardEvent, useState } from 'react';

import { cn } from '@/lib/utils';
import { UPLOAD_ACCEPT } from '@docubot/shared';

import { type DocumentUpload, MAX_DOCUMENT_MB, type UploadItem } from './use-document-upload';

/**
 * Dashed drop target that is also a keyboard-operable button: Enter or Space opens the file
 * picker, so the upload never depends on a mouse. Its accessible name is all of its visible text
 * (prompt, limits, and the empty-state message when present).
 */
export function UploadDropzone({
  upload,
  emptyMessage,
  showHint = true,
}: {
  upload: DocumentUpload;
  /** Shown above the prompt when the zone doubles as an empty state. */
  emptyMessage?: string | undefined;
  /** The accepted types and size limit; hide it when the surrounding copy already says so. */
  showHint?: boolean;
}) {
  const t = useTranslations('kb.uploader');
  const [dragging, setDragging] = useState(false);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      upload.openPicker();
    }
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(true);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void upload.addFiles(Array.from(event.dataTransfer.files));
  };

  const Icon = emptyMessage ? Inbox : Upload;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={upload.openPicker}
      onKeyDown={onKeyDown}
      onDragOver={onDragOver}
      onDragLeave={() => {
        setDragging(false);
      }}
      onDrop={onDrop}
      data-dragging={dragging || undefined}
      className={cn(
        'border-border bg-muted/40 hover:bg-muted focus-visible:ring-ring flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-8 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none',
        dragging && 'border-primary bg-primary-soft',
      )}
    >
      <Icon className="text-foreground size-6" aria-hidden="true" />
      {emptyMessage ? <p className="font-semibold">{emptyMessage}</p> : null}
      <p className="text-sm font-medium">{t('dropzone')}</p>
      {showHint ? (
        <p className="text-muted-foreground text-xs">{t('hint', { maxMb: MAX_DOCUMENT_MB })}</p>
      ) : null}
    </div>
  );
}

/** Uploads in flight (with progress) and files that were rejected, announced politely. */
export function UploadStatus({ items }: { items: readonly UploadItem[] }) {
  const t = useTranslations('kb.uploader');
  return (
    <ul aria-label={t('progressLabel')} aria-live="polite" className="flex flex-col gap-2">
      {items.map((item) =>
        item.state === 'error' ? (
          <li
            key={item.key}
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {item.error}
          </li>
        ) : (
          <li key={item.key} className="border-border rounded-md border px-3 py-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate">{item.name}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {t('uploading')} {Math.round(item.progress * 100)}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={item.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(item.progress * 100)}
              className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full"
            >
              <div
                className="bg-primary h-full transition-[width]"
                style={{ width: `${Math.round(item.progress * 100)}%` }}
              />
            </div>
          </li>
        ),
      )}
    </ul>
  );
}

/** Multi-file picker opened by `openPicker()`; out of the tab order (the zone is the control). */
function HiddenFileInput({
  register,
  onChange,
}: {
  register: DocumentUpload['registerInput'];
  onChange: DocumentUpload['onInputChange'];
}) {
  const t = useTranslations('kb');
  return (
    <input
      ref={register}
      type="file"
      multiple
      accept={UPLOAD_ACCEPT}
      className="hidden"
      aria-label={t('upload')}
      tabIndex={-1}
      onChange={onChange}
    />
  );
}

/**
 * The document uploader: hidden multi-file input, optional drop zone and the per-file status
 * list. The `upload` state comes from `useDocumentUpload()` so other buttons on the page (the
 * "Upload files" action) can open the same picker.
 */
export function DocumentUploader({
  upload,
  showDropzone = true,
  emptyMessage,
  showHint = true,
}: {
  upload: DocumentUpload;
  showDropzone?: boolean;
  emptyMessage?: string | undefined;
  showHint?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <HiddenFileInput register={upload.registerInput} onChange={upload.onInputChange} />
      {showDropzone ? (
        <UploadDropzone upload={upload} emptyMessage={emptyMessage} showHint={showHint} />
      ) : null}
      {upload.items.length > 0 ? <UploadStatus items={upload.items} /> : null}
    </div>
  );
}
