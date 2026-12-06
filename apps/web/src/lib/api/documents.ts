import { type Document, DocumentListSchema } from '@docubot/shared';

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
