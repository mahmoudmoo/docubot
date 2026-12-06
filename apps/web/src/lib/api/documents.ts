import {
  type CreateTextDocument,
  type Document,
  DocumentListSchema,
  DocumentSchema,
} from '@docubot/shared';

import type { ApiClient, UploadProgressListener } from './client';

export function fetchDocuments(api: ApiClient): Promise<Document[]> {
  return api.request('/documents').then((body) => DocumentListSchema.parse(body));
}

/**
 * Uploads one file. The dashboard sends one file per request so every request stays below the
 * hosting platform's request-size cap and each file gets its own progress and error.
 */
export async function uploadDocument(
  api: ApiClient,
  file: File,
  onProgress?: UploadProgressListener,
): Promise<Document[]> {
  const form = new FormData();
  form.append('files', file, file.name);
  return DocumentListSchema.parse(await api.upload('/documents', form, onProgress));
}

/** Adds an FAQ or a titled free text; the API stores it and starts processing it. */
export async function createTextDocument(
  api: ApiClient,
  entry: CreateTextDocument,
): Promise<Document> {
  const body = await api.request('/documents/text', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
  return DocumentSchema.parse(body);
}

/** Deletes a source (and, server-side, everything the bot learned from it). */
export async function deleteDocument(api: ApiClient, id: string): Promise<void> {
  await api.request(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Processes a source again; answers the document, now `PROCESSING`. */
export async function reindexDocument(api: ApiClient, id: string): Promise<Document> {
  const body = await api.request(`/documents/${encodeURIComponent(id)}/reindex`, {
    method: 'POST',
  });
  return DocumentSchema.parse(body);
}

/** Processes every `READY` source again; answers the documents now `PROCESSING`. */
export async function reindexAllDocuments(api: ApiClient): Promise<Document[]> {
  const body = await api.request('/documents/reindex', { method: 'POST' });
  return DocumentListSchema.parse(body);
}
