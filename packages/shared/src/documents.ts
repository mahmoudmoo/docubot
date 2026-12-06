import { z } from 'zod';

/**
 * Largest file the API accepts, per file.
 *
 * The product spec asked for 10 MB, but production runs the API as a Vercel Function, which
 * rejects any request body above 4.5 MB before our code runs (docs/deploy.md). 4 MB leaves room
 * for the multipart envelope, and the dashboard sends one file per request, so every upload that
 * passes this check also fits through Vercel.
 */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
/** Files accepted in one `POST /documents` request. */
export const MAX_FILES_PER_UPLOAD = 5;
/** Documents one workspace may hold in the MVP (Standards §10). */
export const MAX_DOCUMENTS_PER_WORKSPACE = 20;
/** Stored file names are cut to this many characters. */
export const DOCUMENT_NAME_MAX_LENGTH = 200;

export const DocumentTypeSchema = z.enum(['PDF', 'DOCX', 'TXT', 'MD', 'TEXT']);
export const DocumentStatusSchema = z.enum(['PROCESSING', 'READY', 'FAILED']);

export type DocumentType = z.infer<typeof DocumentTypeSchema>;
export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;

/** Uploadable types (`TEXT` is pasted text, DOC-12). */
export type UploadableDocumentType = Exclude<DocumentType, 'TEXT'>;

/**
 * Allow-list of upload extensions, and the MIME types a browser may declare for each.
 * `application/octet-stream` is what browsers send when the OS has no mapping for the extension
 * (common for `.md` on Windows); it is accepted because the declared type is only a first filter:
 * the API decides on the file's actual bytes (magic bytes / UTF-8).
 */
export interface UploadTypeSpec {
  type: UploadableDocumentType;
  extension: string;
  mimeTypes: readonly string[];
}

export const UPLOAD_TYPES: readonly UploadTypeSpec[] = [
  { type: 'PDF', extension: '.pdf', mimeTypes: ['application/pdf'] },
  {
    type: 'DOCX',
    extension: '.docx',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
  { type: 'TXT', extension: '.txt', mimeTypes: ['text/plain'] },
  { type: 'MD', extension: '.md', mimeTypes: ['text/markdown', 'text/x-markdown', 'text/plain'] },
];

export const GENERIC_MIME_TYPE = 'application/octet-stream';

/** Value for an `<input type="file" accept>` attribute. */
export const UPLOAD_ACCEPT = UPLOAD_TYPES.flatMap(({ extension, mimeTypes }) => [
  extension,
  ...mimeTypes,
])
  .filter((value, index, all) => all.indexOf(value) === index)
  .join(',');

/** The upload type implied by a file name's extension (case-insensitive), or `null`. */
export function uploadSpecFromName(fileName: string): UploadTypeSpec | null {
  const lower = fileName.toLowerCase();
  return UPLOAD_TYPES.find(({ extension }) => lower.endsWith(extension)) ?? null;
}

/**
 * Why a document could not be processed (`Document.error`). Stable codes the web app translates.
 */
export const DocumentErrorCode = {
  NO_TEXT_FOUND: 'NO_TEXT_FOUND',
  EXTRACTION_TIMEOUT: 'EXTRACTION_TIMEOUT',
  EXTRACTION_FAILED: 'EXTRACTION_FAILED',
  ENQUEUE_FAILED: 'ENQUEUE_FAILED',
  /** The embedding provider kept failing (rate limit, outage, rejected request). */
  EMBEDDING_FAILED: 'EMBEDDING_FAILED',
  /** Ingestion did not finish in time (slow provider, or the invocation was cut off). */
  TIMEOUT: 'TIMEOUT',
  /** Ingestion failed for another reason (e.g. the database) after every retry. */
  INGESTION_FAILED: 'INGESTION_FAILED',
} as const;

export type DocumentErrorCode = (typeof DocumentErrorCode)[keyof typeof DocumentErrorCode];

/** A document as the API exposes it. Never includes the extracted `content`. */
export const DocumentSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: DocumentTypeSchema,
  status: DocumentStatusSchema,
  sizeBytes: z.number().int().nonnegative(),
  chunkCount: z.number().int().nonnegative(),
  error: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type Document = z.infer<typeof DocumentSchema>;

export const DocumentListSchema = z.array(DocumentSchema);

/** Query of `GET /documents`. */
export const ListDocumentsQuerySchema = z.object({
  status: DocumentStatusSchema.optional(),
});

export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuerySchema>;
