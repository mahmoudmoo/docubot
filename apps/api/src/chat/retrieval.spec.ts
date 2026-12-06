import {
  canAnswer,
  citations,
  debugDetails,
  PREVIEW_LENGTH,
  retrievalRecord,
  type ScoredChunk,
} from './retrieval';

const chunk = (documentId: string, score: number, content = 'text'): ScoredChunk => ({
  chunkId: `${documentId}-${score}`,
  documentId,
  documentName: `${documentId}.pdf`,
  content,
  score,
});

describe('canAnswer', () => {
  it('needs a best score at or above the threshold', () => {
    expect(canAnswer([chunk('a', 0.7)], 0.7)).toBe(true);
    expect(canAnswer([chunk('a', 0.69999), chunk('b', 0.5)], 0.7)).toBe(false);
    expect(canAnswer([], 0)).toBe(false);
  });
});

describe('citations', () => {
  it('cites each document once with its best score, best first, above the threshold only', () => {
    const chunks = [
      chunk('prices', 0.91),
      chunk('faq', 0.8),
      chunk('prices', 0.85),
      chunk('hours', 0.72),
      chunk('insurance', 0.4),
    ];

    expect(citations(chunks, 0.75)).toEqual([
      { documentId: 'prices', documentName: 'prices.pdf', chunkId: 'prices-0.91', score: 0.91 },
      { documentId: 'faq', documentName: 'faq.pdf', chunkId: 'faq-0.8', score: 0.8 },
    ]);
  });

  it('orders by score even when the input is not sorted, and rounds scores', () => {
    expect(
      citations([chunk('b', 0.712345), chunk('a', 0.95), chunk('b', 0.8)], 0.7).map((c) => [
        c.documentId,
        c.score,
      ]),
    ).toEqual([
      ['a', 0.95],
      ['b', 0.8],
    ]);
    expect(citations([chunk('b', 0.712345)], 0.7)[0]?.score).toBe(0.7123);
  });

  it('cites nothing when no chunk reaches the threshold', () => {
    expect(citations([chunk('a', 0.3)], 0.7)).toEqual([]);
  });
});

describe('debugDetails / retrievalRecord', () => {
  it('lists every chunk with a short preview, including those below the threshold', () => {
    const long = 'x'.repeat(PREVIEW_LENGTH + 50);

    expect(debugDetails([chunk('a', 0.9, long), chunk('b', 0.1)], 0.7)).toEqual({
      threshold: 0.7,
      chunks: [
        {
          chunkId: 'a-0.9',
          documentId: 'a',
          documentName: 'a.pdf',
          score: 0.9,
          preview: 'x'.repeat(PREVIEW_LENGTH),
        },
        { chunkId: 'b-0.1', documentId: 'b', documentName: 'b.pdf', score: 0.1, preview: 'text' },
      ],
    });
  });

  it('stores ids and scores only, no text', () => {
    expect(retrievalRecord([chunk('a', 0.9, 'secret text')])).toEqual([
      { chunkId: 'a-0.9', documentId: 'a', score: 0.9 },
    ]);
  });
});
