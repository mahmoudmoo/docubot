'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import type { Document } from '@docubot/shared';

import { DocumentStatusBadge } from './document-status-badge';

/**
 * Source, type, status, chunk count and date of every document. Scrolls horizontally on small
 * screens. The actions column (re-index, delete) arrives with DOC-12.
 */
export function DocumentsTable({ documents }: { documents: readonly Document[] }) {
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
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
