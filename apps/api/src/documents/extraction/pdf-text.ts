import { normalizePdfGlyphs } from './normalize-text';

/** The parts of a pdf.js text item this module reads. */
export interface PdfTextItem {
  str: string;
  dir: string;
  /** `[a, b, c, d, x, y]`; x/y is the item's baseline origin on the page. */
  transform: number[];
}

/** Baselines closer than this (PDF units) belong to the same line. */
const LINE_TOLERANCE = 2;

const isStrongLtr = (item: PdfTextItem) => item.dir === 'ltr' && item.str.trim() !== '';

/**
 * Rebuilds reading-order lines from positioned text items.
 *
 * pdf.js returns items in drawing order. For Arabic, many producers (Chrome, Word) draw each
 * shaped glyph as its own item from left to right, so joining them as-is yields reversed,
 * scrambled words. Items are therefore grouped by baseline, and a line whose items are mostly
 * right-to-left is read from right to left. Left-to-right runs inside it (numbers, Latin words)
 * keep their own left-to-right order.
 */
export function layoutPdfLines(items: readonly PdfTextItem[]): string[] {
  const lines: { y: number; items: PdfTextItem[] }[] = [];
  for (const item of items) {
    const y = item.transform[5] ?? 0;
    let line = lines.find((candidate) => Math.abs(candidate.y - y) < LINE_TOLERANCE);
    if (!line) {
      line = { y, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  // PDF y grows upwards: the top line has the largest y.
  lines.sort((a, b) => b.y - a.y);

  return lines.map(({ items: lineItems }) => {
    const rtlCount = lineItems.filter((item) => item.dir === 'rtl').length;
    const rtl = rtlCount > lineItems.filter(isStrongLtr).length;
    const x = (item: PdfTextItem) => item.transform[4] ?? 0;
    const sorted = [...lineItems].sort((a, b) => (rtl ? x(b) - x(a) : x(a) - x(b)));
    if (!rtl) {
      return sorted.map((item) => item.str).join('');
    }

    const ordered: PdfTextItem[] = [];
    let ltrRun: PdfTextItem[] = [];
    for (const item of sorted) {
      if (isStrongLtr(item)) {
        ltrRun.push(item);
        continue;
      }
      ordered.push(...ltrRun.reverse(), item);
      ltrRun = [];
    }
    ordered.push(...ltrRun.reverse());
    return ordered.map((item) => item.str).join('');
  });
}

/**
 * Extracts the text of every page of a PDF, in reading order, using unpdf's serverless build
 * of pdf.js (no native canvas, no worker thread).
 *
 * @throws when the bytes are not a readable PDF (corrupt, encrypted).
 */
export async function extractPdfText(buffer: Buffer): Promise<string> {
  // unpdf is ESM-only; a dynamic import loads it from this CommonJS module.
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: PdfTextItem[] = content.items.flatMap((item) => ('str' in item ? [item] : []));
      pages.push(layoutPdfLines(items).join('\n'));
    }
    return normalizePdfGlyphs(pages.join('\n\n'));
  } finally {
    await pdf.loadingTask.destroy();
  }
}
