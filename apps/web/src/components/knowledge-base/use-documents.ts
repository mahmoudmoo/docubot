'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchDocuments } from '@/lib/api/documents';
import { useApiClient } from '@/lib/api/use-api-client';
import type { Document } from '@docubot/shared';

export const DOCUMENTS_QUERY_KEY = ['documents'] as const;
export const POLL_INTERVAL_MS = 3000;

/** Poll only while something is still being processed; an idle page makes no requests. */
export function pollWhileProcessing(documents: readonly Document[] | undefined): number | false {
  return documents?.some((document) => document.status === 'PROCESSING') === true
    ? POLL_INTERVAL_MS
    : false;
}

/** The workspace's documents, refreshed every 3 s while any of them is PROCESSING. */
export function useDocuments() {
  const api = useApiClient();
  return useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: () => fetchDocuments(api),
    refetchInterval: (query) => pollWhileProcessing(query.state.data),
  });
}
