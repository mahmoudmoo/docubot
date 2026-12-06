'use client';

import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import { type ChatDebugEvent, DEFAULT_SIMILARITY_THRESHOLD, detectLanguage } from '@docubot/shared';

/** Similarity scores are shown with two decimals, like the threshold (0.60). */
export const formatScore = (score: number) => score.toFixed(2);

export interface RetrievalPanelProps {
  /** Debug details of the last question; null before the first one. */
  retrieval: ChatDebugEvent | null;
  className?: string;
}

/**
 * Why the bot answered (or didn't): every chunk retrieved for the last question with its
 * similarity, green at or above the bot's threshold and amber below it. Colour is never the
 * only signal — each score also carries an "above / below the threshold" label for screen
 * readers.
 */
export function RetrievalPanel({ retrieval, className }: RetrievalPanelProps) {
  const t = useTranslations('playground.retrieval');
  // Before the first question the bot's own threshold is not known yet: show the default.
  const threshold = formatScore(retrieval?.threshold ?? DEFAULT_SIMILARITY_THRESHOLD);
  const best = retrieval?.chunks[0]?.score;
  const belowThreshold = retrieval !== null && (best === undefined || best < retrieval.threshold);

  return (
    <section
      aria-labelledby="retrieval-title"
      className={cn('bg-background border-border rounded-lg border p-4', className)}
    >
      <h2 id="retrieval-title" className="text-base font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground mt-1 text-xs">{t('description', { threshold })}</p>

      {retrieval === null ? (
        <p className="text-muted-foreground border-border mt-3 rounded-md border border-dashed p-4 text-center text-sm">
          {t('empty')}
        </p>
      ) : retrieval.chunks.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">{t('noChunks')}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {retrieval.chunks.map((chunk) => {
            const above = chunk.score >= retrieval.threshold;
            return (
              <li
                key={chunk.chunkId}
                className="border-border rounded-md border p-2.5"
                data-testid="retrieval-chunk"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <bdi className="truncate text-xs font-semibold">{chunk.documentName}</bdi>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-semibold tabular-nums',
                      above ? 'text-success' : 'text-warning',
                    )}
                    data-score={chunk.score}
                    data-above={above}
                  >
                    {formatScore(chunk.score)}
                    <span className="sr-only">, {t(above ? 'above' : 'below')}</span>
                  </span>
                </div>
                <p
                  dir={detectLanguage(chunk.preview) === 'ar' ? 'rtl' : 'ltr'}
                  className="text-muted-foreground mt-1 line-clamp-3 text-xs"
                >
                  {chunk.preview}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {belowThreshold && retrieval.chunks.length > 0 ? (
        <p className="text-warning mt-3 text-xs">{t('belowNote', { threshold })}</p>
      ) : null}
    </section>
  );
}
