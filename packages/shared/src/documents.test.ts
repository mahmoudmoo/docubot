import { describe, expect, it } from 'vitest';

import {
  DocumentSchema,
  ListDocumentsQuerySchema,
  MAX_DOCUMENT_BYTES,
  UPLOAD_ACCEPT,
  uploadSpecFromName,
} from './documents';

describe('uploadSpecFromName', () => {
  it.each([
    ['prices-2026.pdf', 'PDF'],
    ['Booking-Policy.DOCX', 'DOCX'],
    ['faq.txt', 'TXT'],
    ['clinic hours.md', 'MD'],
    ['الأسعار.pdf', 'PDF'],
  ])('%s -> %s', (name, type) => {
    expect(uploadSpecFromName(name)?.type).toBe(type);
  });

  it.each(['photo.png', 'legacy.doc', 'archive.pdf.zip', 'noextension', 'md'])(
    'rejects %s',
    (name) => {
      expect(uploadSpecFromName(name)).toBeNull();
    },
  );
});

describe('upload constants', () => {
  it('keeps the per-file limit under the 4.5 MB Vercel request cap', () => {
    expect(MAX_DOCUMENT_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });

  it('lists every extension once in the accept attribute', () => {
    const parts = UPLOAD_ACCEPT.split(',');
    expect(parts).toEqual(expect.arrayContaining(['.pdf', '.docx', '.txt', '.md']));
    expect(new Set(parts).size).toBe(parts.length);
  });
});

describe('DocumentSchema', () => {
  const doc = {
    id: 'd1',
    name: 'faq.txt',
    type: 'TXT',
    status: 'PROCESSING',
    sizeBytes: 10,
    chunkCount: 0,
    error: null,
    createdAt: '2026-12-02T10:00:00.000Z',
  };

  it('strips extracted content', () => {
    expect(DocumentSchema.parse({ ...doc, content: 'secret text' })).not.toHaveProperty('content');
  });

  it('rejects an unknown status', () => {
    expect(DocumentSchema.safeParse({ ...doc, status: 'DONE' }).success).toBe(false);
  });
});

describe('ListDocumentsQuerySchema', () => {
  it('accepts an optional status filter', () => {
    expect(ListDocumentsQuerySchema.parse({})).toEqual({});
    expect(ListDocumentsQuerySchema.parse({ status: 'FAILED' })).toEqual({ status: 'FAILED' });
    expect(ListDocumentsQuerySchema.safeParse({ status: 'nope' }).success).toBe(false);
  });
});
