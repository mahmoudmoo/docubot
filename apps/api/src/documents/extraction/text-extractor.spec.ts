import { documentFixture } from '../../../test/fixtures/documents';
import { layoutPdfLines, type PdfTextItem } from './pdf-text';
import { type ExtractionStrategies, TextExtractor } from './text-extractor';

describe('TextExtractor (real parsers, fixtures)', () => {
  const extractor = new TextExtractor();

  it('extracts an English PDF', async () => {
    const result = await extractor.extract('PDF', documentFixture('english.pdf'));
    expect(result).toEqual({
      ok: true,
      text: 'Smile Care Dental Clinic\nTeeth cleaning costs 500 EGP.\nWe are open Saturday to Thursday.',
    });
  });

  it('extracts an Arabic PDF in reading order with regular letters', async () => {
    const result = await extractor.extract('PDF', documentFixture('arabic.pdf'));
    expect(result.ok).toBe(true);
    const text = result.ok ? result.text : '';
    expect(text).toContain('العيادة مفتوحة من السبت إلى الخميس.');
    expect(text).toContain('تنظيف الأسنان يكلف خمسمائة جنيه.');
    // No presentation-form code points left.
    expect(text).not.toMatch(/[\uFB50-\uFDFF\uFE70-\uFEFF]/);
  });

  it('marks a scanned PDF (no text layer) as NO_TEXT_FOUND', async () => {
    await expect(extractor.extract('PDF', documentFixture('scanned.pdf'))).resolves.toEqual({
      ok: false,
      error: 'NO_TEXT_FOUND',
    });
  });

  it('reports a corrupt PDF as EXTRACTION_FAILED', async () => {
    const corrupt = Buffer.from('%PDF-1.7\nthis is not really a pdf');
    await expect(extractor.extract('PDF', corrupt)).resolves.toEqual({
      ok: false,
      error: 'EXTRACTION_FAILED',
    });
  });

  it('extracts raw text from a DOCX, Arabic included', async () => {
    const result = await extractor.extract('DOCX', documentFixture('booking-policy.docx'));
    expect(result).toEqual({
      ok: true,
      text: 'Booking policy\n\nCancel at least 24 hours before your appointment.\n\nيجب الإلغاء قبل الموعد بـ 24 ساعة على الأقل.',
    });
  });

  it('decodes TXT as UTF-8', async () => {
    const result = await extractor.extract('TXT', documentFixture('faq.txt'));
    expect(result.ok && result.text).toContain('س: ما هي مواعيد العمل؟');
  });

  it('decodes MD as UTF-8 and keeps the markdown', async () => {
    await expect(extractor.extract('MD', documentFixture('clinic-locations.md'))).resolves.toEqual({
      ok: true,
      text: '# Clinic locations\n\n- **Maadi**: 9 Road 233\n- **Zamalek**: 12 Brazil Street',
    });
  });

  it('treats whitespace-only text as NO_TEXT_FOUND', async () => {
    await expect(extractor.extract('TXT', Buffer.from(' \n\u0000\n'))).resolves.toEqual({
      ok: false,
      error: 'NO_TEXT_FOUND',
    });
  });
});

describe('TextExtractor (timeouts and failures)', () => {
  const stub = (strategy: ExtractionStrategies['PDF']): ExtractionStrategies => ({
    PDF: strategy,
    DOCX: strategy,
    TXT: strategy,
    MD: strategy,
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives up after the timeout with EXTRACTION_TIMEOUT', async () => {
    jest.useFakeTimers();
    const extractor = new TextExtractor(
      stub(() => new Promise<string>(() => undefined)),
      15_000,
    );
    const pending = extractor.extract('PDF', Buffer.from('x'));
    await jest.advanceTimersByTimeAsync(15_000);
    await expect(pending).resolves.toEqual({ ok: false, error: 'EXTRACTION_TIMEOUT' });
  });

  it('maps a non-Error rejection to EXTRACTION_FAILED', async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test.
    const extractor = new TextExtractor(stub(() => Promise.reject('boom')));
    await expect(extractor.extract('DOCX', Buffer.from('x'))).resolves.toEqual({
      ok: false,
      error: 'EXTRACTION_FAILED',
    });
  });
});

describe('layoutPdfLines', () => {
  const item = (str: string, x: number, y: number, dir = 'ltr'): PdfTextItem => ({
    str,
    dir,
    transform: [1, 0, 0, 1, x, y],
  });

  it('orders lines top to bottom and LTR items left to right', () => {
    expect(
      layoutPdfLines([item('world', 50, 700), item('Hello ', 10, 700), item('Next', 10, 680)]),
    ).toEqual(['Hello world', 'Next']);
  });

  it('reads an RTL line right to left but keeps LTR runs in their own order', () => {
    // Drawn left to right as 1, 2, space, ج, ب, ا; read right to left as ابج, space, then 12.
    const items = [
      item('1', 10, 500),
      item('2', 16, 500),
      item(' ', 22, 500),
      item('ج', 30, 500, 'rtl'),
      item('ب', 40, 500, 'rtl'),
      item('ا', 50, 500, 'rtl'),
    ];
    expect(layoutPdfLines(items)).toEqual(['ابج 12']);
  });

  it('handles items without a transform position', () => {
    expect(layoutPdfLines([{ str: 'x', dir: 'ltr', transform: [] }])).toEqual(['x']);
  });
});
