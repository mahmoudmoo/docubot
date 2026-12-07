import { changePct, percentOf, rankQuestions, StatsService } from './stats.service';

describe('changePct', () => {
  it.each([
    [128, 108, 19],
    [5, 10, -50],
    [10, 10, 0],
    [0, 4, -100],
  ])('%i vs %i is %i %%', (current, previous, expected) => {
    expect(changePct(current, previous)).toBe(expected);
  });

  it('is null when the previous period is empty', () => {
    expect(changePct(7, 0)).toBeNull();
    expect(changePct(0, 0)).toBeNull();
  });
});

describe('percentOf', () => {
  it('rounds and tolerates an empty whole', () => {
    expect(percentOf(2, 3)).toBe(67);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe('rankQuestions', () => {
  const row = (content: string, language: 'AR' | 'EN' | null = null) => ({ content, language });

  it('groups spelling variants, shows the newest spelling and ranks by count', () => {
    const ranked = rankQuestions(
      [
        row('الكشف بكام؟', 'AR'),
        row('Do you accept insurance?', 'EN'),
        row('الكشف بكام', 'AR'),
        row('  DO YOU ACCEPT INSURANCE ', 'EN'),
        row('الكشف  بكام!!', 'AR'),
      ],
      5,
    );
    expect(ranked).toEqual([
      { text: 'الكشف بكام؟', language: 'AR', count: 3 },
      { text: 'Do you accept insurance?', language: 'EN', count: 2 },
    ]);
  });

  it('breaks ties by recency, caps the list and skips punctuation-only messages', () => {
    const ranked = rankQuestions([row('b'), row('???'), row('a'), row('c')], 2);
    expect(ranked.map((q) => q.text)).toEqual(['b', 'a']);
  });

  it('detects the language when the message has none', () => {
    const [arabic, english] = rankQuestions([row('فين الفرع؟'), row('where is it')], 5);
    expect([arabic?.language, english?.language]).toEqual(['AR', 'EN']);
  });
});

describe('StatsService.overview', () => {
  const now = new Date('2026-12-07T12:00:00.000Z');

  function setup() {
    const repo = {
      conversationAggregates: jest
        .fn()
        .mockResolvedValue({ current: 6, previous: 5, unanswered: 2, unansweredWithLead: 1 }),
      answerAggregates: jest.fn().mockResolvedValue({ answered: 4, fromDocuments: 3 }),
      documentTotals: jest.fn().mockResolvedValue({ documents: 5, chunks: 80 }),
      visitorQuestions: jest.fn().mockResolvedValue([{ content: 'Hi?', language: 'EN' }]),
      attention: jest
        .fn()
        .mockResolvedValue([{ conversationId: 'c1', question: 'Q', hasLead: true }]),
    };
    return { repo, service: new StatsService(repo as never) };
  }

  it('assembles every metric for the workspace and the 7-day window', async () => {
    const { repo, service } = setup();

    const overview = await service.overview('ws-1', '7d', now);

    expect(overview).toEqual({
      conversations: { value: 6, changePct: 20 },
      messagesAnswered: { value: 4, fromDocumentsPct: 75 },
      unanswered: { value: 2, withLead: 1 },
      documents: { value: 5, chunks: 80 },
      topQuestions: [{ text: 'Hi?', language: 'EN', count: 1 }],
      attention: [{ conversationId: 'c1', question: 'Q', hasLead: true }],
    });
    const since = new Date('2026-11-30T12:00:00.000Z');
    expect(repo.conversationAggregates).toHaveBeenCalledWith(
      'ws-1',
      since,
      new Date('2026-11-23T12:00:00.000Z'),
    );
    expect(repo.answerAggregates).toHaveBeenCalledWith('ws-1', since);
    expect(repo.documentTotals).toHaveBeenCalledWith('ws-1');
  });

  it('uses a 30-day window for 30d', async () => {
    const { repo, service } = setup();

    await service.overview('ws-1', '30d', now);

    expect(repo.visitorQuestions).toHaveBeenCalledWith(
      'ws-1',
      new Date('2026-11-07T12:00:00.000Z'),
    );
  });
});
