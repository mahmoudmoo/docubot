'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { useToast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/client';
import { deleteDocument, reindexDocument } from '@/lib/api/documents';
import { useApiClient } from '@/lib/api/use-api-client';
import type { Document } from '@docubot/shared';

import { isolateDirection } from './use-document-upload';
import { DOCUMENTS_QUERY_KEY } from './use-documents';

interface Snapshot {
  previous: Document[] | undefined;
}

/**
 * Row actions of the documents table. Both update the cached list first, so the table reacts at
 * once, and put the previous list back (with an error toast) when the API refuses.
 */
export function useDocumentActions() {
  const t = useTranslations('kb.actions');
  const api = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  const change = async (update: (current: Document[]) => Document[]): Promise<Snapshot> => {
    // An in-flight poll must not overwrite the optimistic state when it lands.
    await queryClient.cancelQueries({ queryKey: DOCUMENTS_QUERY_KEY });
    const previous = queryClient.getQueryData<Document[]>(DOCUMENTS_QUERY_KEY);
    queryClient.setQueryData<Document[]>(DOCUMENTS_QUERY_KEY, (current) => update(current ?? []));
    return { previous };
  };
  const rollback = (snapshot: Snapshot | undefined) => {
    queryClient.setQueryData(DOCUMENTS_QUERY_KEY, snapshot?.previous);
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY });

  const remove = useMutation<unknown, Error, Document, Snapshot>({
    mutationFn: (document) => deleteDocument(api, document.id),
    onMutate: (document) => change((current) => current.filter(({ id }) => id !== document.id)),
    onSuccess: (_result, document) => {
      toast.show(t('deleted', { name: isolateDirection(document.name) }));
    },
    onError: (_error, document, snapshot) => {
      rollback(snapshot);
      toast.show(t('deleteFailed', { name: isolateDirection(document.name) }), 'error');
    },
    onSettled: refresh,
  });

  const reindex = useMutation<Document, Error, Document, Snapshot>({
    mutationFn: (document) => reindexDocument(api, document.id),
    onMutate: (document) =>
      change((current) =>
        current.map((item) =>
          item.id === document.id ? { ...item, status: 'PROCESSING', error: null } : item,
        ),
      ),
    onError: (error, document, snapshot) => {
      rollback(snapshot);
      const busy = error instanceof ApiRequestError && error.status === 409;
      toast.show(
        t(busy ? 'alreadyProcessing' : 'reindexFailed', { name: isolateDirection(document.name) }),
        'error',
      );
    },
    onSettled: refresh,
  });

  return { remove, reindex };
}
