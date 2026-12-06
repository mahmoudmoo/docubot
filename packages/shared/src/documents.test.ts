import { describe, expect, it } from 'vitest';

import {
  CreateTextDocumentSchema,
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

describe('CreateTextDocumentSchema', () => {
  it('accepts an FAQ and trims it', () => {
    expect(
      CreateTextDocumentSchema.parse({ question: '  Open on Friday?  ', answer: ' Yes, 2 PM. ' }),
    ).toEqual({ question: 'Open on Friday?', answer: 'Yes, 2 PM.' });
  });

  it('accepts a titled free text', () => {
    expect(
      CreateTextDocumentSchema.parse({ title: 'Parking', text: 'Behind the building.' }),
    ).toEqual({ title: 'Parking', text: 'Behind the building.' });
  });

  it.each([
    ['too short a question', { question: 'Hi', answer: 'Hello there' }],
    ['a blank answer', { question: 'Open on Friday?', answer: '    ' }],
    ['too long a question', { question: 'q'.repeat(301), answer: 'abc' }],
    ['too long an answer', { question: 'Open?', answer: 'a'.repeat(5001) }],
    ['both shapes at once', { question: 'Open?', answer: 'Yes', title: 'x' }],
    ['unknown keys', { question: 'Open?', answer: 'Yes', workspaceId: 'w1' }],
    ['nothing', {}],
  ])('rejects %s', (_name, body) => {
    expect(CreateTextDocumentSchema.safeParse(body).success).toBe(false);
  });

  it('accepts the exact limits', () => {
    expect(
      CreateTextDocumentSchema.safeParse({ question: 'q'.repeat(300), answer: 'a'.repeat(5000) })
        .success,
    ).toBe(true);
  });
});
