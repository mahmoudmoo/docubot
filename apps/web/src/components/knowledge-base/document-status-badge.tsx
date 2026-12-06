'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { Badge, type BadgeStatus } from '@/components/ui/badge';
import { type Document, DocumentErrorCode, type DocumentStatus } from '@docubot/shared';

const BADGE: Record<DocumentStatus, BadgeStatus> = {
  READY: 'ready',
  PROCESSING: 'processing',
  FAILED: 'failed',
};

// Every code the API can store has a translation (kb.documentErrors.*); others fall back to "unknown".
const KNOWN_ERRORS: ReadonlySet<string> = new Set(Object.values(DocumentErrorCode));

const isKnownError = (error: string): error is DocumentErrorCode => KNOWN_ERRORS.has(error);

/**
 * Ready / Processing / Failed. A failed document's badge is focusable and shows why it failed in
 * a tooltip (on hover and on keyboard focus); the reason is also its accessible description.
 */
export function DocumentStatusBadge({
  document,
}: {
  document: Pick<Document, 'status' | 'error'>;
}) {
  const t = useTranslations('kb');
  const tooltipId = useId();
  const label = t(`status.${document.status}`);
  const badgeStatus = BADGE[document.status];

  if (document.status !== 'FAILED') {
    return <Badge status={badgeStatus}>{label}</Badge>;
  }

  const reason =
    document.error !== null && isKnownError(document.error)
      ? t(`documentErrors.${document.error}`)
      : t('documentErrors.unknown');
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-describedby={tooltipId}
        className="focus-visible:ring-ring rounded-full focus-visible:ring-2 focus-visible:outline-none"
      >
        <Badge status={badgeStatus}>{label}</Badge>
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className="bg-foreground text-background invisible absolute start-0 top-full z-10 mt-1 w-60 rounded-md px-2.5 py-1.5 text-xs font-normal whitespace-normal opacity-0 shadow-md transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        {reason}
      </span>
    </span>
  );
}
