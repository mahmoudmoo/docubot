'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import type { Document } from '@docubot/shared';

import { DocumentStatusBadge } from './document-status-badge';
import { isolateDirection } from './use-document-upload';

/**
 * Source, type, status, chunk count and date of every document. Scrolls horizontally on small
 * screens. The last column holds the row actions; its header is visually hidden but read by
 * screen readers.
 */
export function DocumentsTable({
  documents,
  onReindex,
  onDelete,
}: {
  documents: readonly Document[];
  onReindex: (document: Document) => void;
  onDelete: (document: Document) => void;
}) {
  const t = useTranslations('kb');
  const format = useFormatter();

  return (
    <Table label={t('tableLabel')} className="bg-background min-w-[40rem]">
      <thead>
        <tr>
          <TableHeaderCell>{t('columns.source')}</TableHeaderCell>
          <TableHeaderCell>{t('columns.type')}</TableHeaderCell>
          <TableHeaderCell>{t('columns.status')}</TableHeaderCell>
          <TableHeaderCell>{t('columns.chunks')}</TableHeaderCell>
          <TableHeaderCell>{t('columns.added')}</TableHeaderCell>
          <TableHeaderCell>
            <span className="sr-only">{t('columns.actions')}</span>
          </TableHeaderCell>
        </tr>
      </thead>
      <tbody>
        {documents.map((document) => (
          <tr key={document.id}>
            <TableCell className="max-w-72 truncate font-medium" title={document.name}>
              {document.name}
            </TableCell>
            <TableCell>{t(`types.${document.type}`)}</TableCell>
            <TableCell>
              <DocumentStatusBadge document={document} />
            </TableCell>
            <TableCell>
              {document.status === 'READY' ? (
                format.number(document.chunkCount)
              ) : (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">{t('notCounted')}</span>
                </>
              )}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <time dateTime={document.createdAt}>
                {format.dateTime(new Date(document.createdAt), { month: 'short', day: 'numeric' })}
              </time>
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <div className="flex gap-3 text-xs font-medium">
                <button
                  type="button"
                  disabled={document.status === 'PROCESSING'}
                  onClick={() => {
                    onReindex(document);
                  }}
                  aria-label={t('actions.reindexLabel', { name: isolateDirection(document.name) })}
                  className="text-primary focus-visible:ring-ring rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                >
                  {t('actions.reindex')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(document);
                  }}
                  aria-label={t('actions.deleteLabel', { name: isolateDirection(document.name) })}
                  className="text-danger focus-visible:ring-ring rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
                >
                  {t('actions.delete')}
                </button>
              </div>
            </TableCell>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
