import { PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';

import {
  ErrorCode,
  GENERIC_MIME_TYPE,
  MAX_DOCUMENT_BYTES,
  type UploadableDocumentType,
  uploadSpecFromName,
} from '@docubot/shared';

/** The parts of a Multer file the validator reads. */
export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Whether a value has the shape of a Multer memory-storage file. */
export function isIncomingFile(value: unknown): value is IncomingFile {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const file = value as Partial<Record<keyof IncomingFile, unknown>>;
  return (
    typeof file.originalname === 'string' &&
    typeof file.mimetype === 'string' &&
    typeof file.size === 'number' &&
    Buffer.isBuffer(file.buffer)
  );
}

const PDF_MAGIC = Buffer.from('%PDF-', 'latin1');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/**
 * A DOCX is a ZIP (OOXML) whose entries include `[Content_Types].xml` and the `word/` part.
 * Entry names are stored uncompressed in the ZIP headers, so a byte search finds them.
 * This rejects other ZIPs (xlsx, jar, plain archives) and legacy `.doc` (OLE) files.
 */
function looksLikeDocx(buffer: Buffer): boolean {
  return (
    buffer.subarray(0, 4).equals(ZIP_MAGIC) &&
    buffer.includes('[Content_Types].xml') &&
    buffer.includes('word/')
  );
}

function isUtf8(buffer: Buffer): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

const CONTENT_CHECKS = new Map<UploadableDocumentType, (buffer: Buffer) => boolean>([
  ['PDF', (buffer) => buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)],
  ['DOCX', looksLikeDocx],
  ['TXT', isUtf8],
  ['MD', isUtf8],
]);

function unsupported(name: string): UnsupportedMediaTypeException {
  return new UnsupportedMediaTypeException({
    code: ErrorCode.UNSUPPORTED_FILE_TYPE,
    message: `"${name}" is not a PDF, DOCX, TXT or MD file`,
  });
}

/**
 * Decides what an uploaded file really is, or rejects it.
 *
 * Threat: a malicious file disguised as a document (an executable or HTML renamed `.pdf`, a
 * spoofed `Content-Type`). Three independent checks must agree: the extension is on the
 * allow-list, the declared MIME type fits that extension (or is the generic type browsers send
 * when they don't know), and the bytes themselves match the format (magic bytes for PDF/DOCX,
 * strict UTF-8 for text). The client-side check in the dashboard is only a convenience.
 *
 * @throws PayloadTooLargeException (413 `FILE_TOO_LARGE`) above `MAX_DOCUMENT_BYTES`.
 * @throws UnsupportedMediaTypeException (415 `UNSUPPORTED_FILE_TYPE`) when any check fails.
 */
export function validateUpload(file: IncomingFile): UploadableDocumentType {
  if (file.size > MAX_DOCUMENT_BYTES || file.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new PayloadTooLargeException({
      code: ErrorCode.FILE_TOO_LARGE,
      message: `"${file.originalname}" is larger than ${MAX_DOCUMENT_BYTES / 1024 / 1024} MB`,
    });
  }

  const spec = uploadSpecFromName(file.originalname);
  if (spec === null) {
    throw unsupported(file.originalname);
  }

  const declared = file.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';
  const mimeOk = declared === GENERIC_MIME_TYPE || spec.mimeTypes.includes(declared);
  const contentOk = CONTENT_CHECKS.get(spec.type)?.(file.buffer) ?? false;
  if (!mimeOk || !contentOk) {
    throw unsupported(file.originalname);
  }
  return spec.type;
}
