import { HttpException } from '@nestjs/common';

import { MAX_DOCUMENT_BYTES } from '@docubot/shared';

import { type DocumentFixture, documentFixture } from '../../../test/fixtures/documents';
import { type IncomingFile, validateUpload } from './file-validator';

const file = (originalname: string, mimetype: string, buffer: Buffer): IncomingFile => ({
  originalname,
  mimetype,
  size: buffer.length,
  buffer,
});

function rejection(input: IncomingFile): { status: number; code: unknown } {
  try {
    validateUpload(input);
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), code: (error.getResponse() as { code: unknown }).code };
    }
    throw error;
  }
  throw new Error('expected a rejection');
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

describe('validateUpload', () => {
  it.each([
    ['english.pdf', 'application/pdf', 'PDF'],
    ['arabic.pdf', 'application/octet-stream', 'PDF'],
    ['booking-policy.docx', DOCX_MIME, 'DOCX'],
    ['faq.txt', 'text/plain', 'TXT'],
    ['clinic-locations.md', 'text/markdown', 'MD'],
    ['clinic-locations.md', 'text/plain; charset=utf-8', 'MD'],
  ])('accepts %s declared as %s', (name, mime, type) => {
    expect(validateUpload(file(name, mime, documentFixture(name as DocumentFixture)))).toBe(type);
  });

  it('rejects an extension outside the allow-list', () => {
    expect(rejection(file('photo.png', 'image/png', Buffer.from([0x89, 0x50])))).toEqual({
      status: 415,
      code: 'UNSUPPORTED_FILE_TYPE',
    });
  });

  it('rejects a spoofed extension (HTML renamed to .pdf)', () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    expect(rejection(file('prices.pdf', 'application/pdf', html))).toEqual({
      status: 415,
      code: 'UNSUPPORTED_FILE_TYPE',
    });
  });

  it('rejects a PDF renamed to .docx', () => {
    expect(rejection(file('policy.docx', DOCX_MIME, documentFixture('english.pdf'))).status).toBe(
      415,
    );
  });

  it('rejects a ZIP that is not a Word document', () => {
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('data.csv')]);
    expect(rejection(file('policy.docx', DOCX_MIME, zip)).status).toBe(415);
  });

  it('rejects a declared MIME type that contradicts the extension', () => {
    expect(
      rejection(file('english.pdf', 'image/jpeg', documentFixture('english.pdf'))).status,
    ).toBe(415);
  });

  it('rejects binary content in a .txt file', () => {
    const binary = Buffer.from([0x66, 0x61, 0xff, 0xfe, 0x00, 0xc3]);
    expect(rejection(file('faq.txt', 'text/plain', binary)).code).toBe('UNSUPPORTED_FILE_TYPE');
  });

  it('rejects files above the size limit with 413', () => {
    const big = Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x61);
    expect(rejection(file('big.txt', 'text/plain', big))).toEqual({
      status: 413,
      code: 'FILE_TOO_LARGE',
    });
  });
});
