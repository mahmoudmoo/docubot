import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { DocumentErrorCode, type UploadableDocumentType } from '@docubot/shared';

import { normalizeText } from './normalize-text';
import { extractPdfText } from './pdf-text';

/** Turns a file's bytes into raw text. Throws when the file cannot be read. */
export type ExtractionStrategy = (buffer: Buffer) => Promise<string>;
export type ExtractionStrategies = Record<UploadableDocumentType, ExtractionStrategy>;

/**
 * Both variants declare both fields, so callers read them without narrowing on `ok`. Vercel
 * type-checks the API with non-strict compiler options, where a boolean discriminant does not
 * narrow and `result.error` would not compile.
 */
export type ExtractionResult =
  | { ok: true; text: string; error?: undefined }
  | {
      ok: false;
      text?: undefined;
      error: Exclude<DocumentErrorCode, typeof DocumentErrorCode.ENQUEUE_FAILED>;
    };

/** DI token to replace the strategies (tests). */
export const EXTRACTION_STRATEGIES = Symbol('EXTRACTION_STRATEGIES');
/** DI token to replace the timeout (tests). */
export const EXTRACTION_TIMEOUT_MS = Symbol('EXTRACTION_TIMEOUT_MS');

/** Hard cap on one file's extraction, so a pathological file cannot hold the request. */
export const DEFAULT_EXTRACTION_TIMEOUT_MS = 15_000;

async function extractDocxText(buffer: Buffer): Promise<string> {
  // Loaded on first use so cold starts that never see a DOCX skip it.
  const mammoth = await import('mammoth');
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
}

/** Plain text files were already checked to be valid UTF-8 by the upload validator. */
const decodeUtf8 = (buffer: Buffer) => Promise.resolve(new TextDecoder('utf-8').decode(buffer));

export const DEFAULT_EXTRACTION_STRATEGIES: ExtractionStrategies = {
  PDF: extractPdfText,
  DOCX: extractDocxText,
  TXT: decodeUtf8,
  MD: decodeUtf8,
};

class ExtractionTimeoutError extends Error {}

/**
 * Extracts and normalises the text of an uploaded document (strategy per type).
 *
 * Failures are results, not exceptions: a scanned PDF or a corrupt DOCX is still stored, as a
 * `FAILED` document whose `error` tells the owner why, instead of failing the whole upload.
 *
 * Threat: a crafted file that makes the parser spin. Extraction is raced against a timeout so
 * the request answers (`EXTRACTION_TIMEOUT`) instead of hanging until the platform kills it.
 * The parser keeps running in the background until it yields; the original bytes are dropped
 * with the request either way.
 */
@Injectable()
export class TextExtractor {
  private readonly logger = new Logger(TextExtractor.name);

  constructor(
    @Optional()
    @Inject(EXTRACTION_STRATEGIES)
    private readonly strategies: ExtractionStrategies = DEFAULT_EXTRACTION_STRATEGIES,
    @Optional()
    @Inject(EXTRACTION_TIMEOUT_MS)
    private readonly timeoutMs: number = DEFAULT_EXTRACTION_TIMEOUT_MS,
  ) {}

  async extract(type: UploadableDocumentType, buffer: Buffer): Promise<ExtractionResult> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new ExtractionTimeoutError());
      }, this.timeoutMs);
    });

    try {
      const raw = await Promise.race([this.strategyFor(type)(buffer), timeout]);
      const text = normalizeText(raw);
      return text === ''
        ? { ok: false, error: DocumentErrorCode.NO_TEXT_FOUND }
        : { ok: true, text };
    } catch (error) {
      if (error instanceof ExtractionTimeoutError) {
        return { ok: false, error: DocumentErrorCode.EXTRACTION_TIMEOUT };
      }
      // Parser messages may quote file content; log only the type and error class.
      this.logger.warn(
        { type, errorName: error instanceof Error ? error.name : typeof error },
        'Text extraction failed',
      );
      return { ok: false, error: DocumentErrorCode.EXTRACTION_FAILED };
    } finally {
      clearTimeout(timer);
    }
  }

  private strategyFor(type: UploadableDocumentType): ExtractionStrategy {
    switch (type) {
      case 'PDF':
        return this.strategies.PDF;
      case 'DOCX':
        return this.strategies.DOCX;
      case 'TXT':
        return this.strategies.TXT;
      case 'MD':
        return this.strategies.MD;
    }
  }
}
