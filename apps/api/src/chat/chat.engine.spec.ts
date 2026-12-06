import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';

import { type ChatEvent } from '@docubot/shared';

import { EmbeddingError } from '../ai/embedding-provider';
import { FakeAiProvider } from '../ai/fake-ai.provider';
import { LlmError, type LlmProvider, type LlmStreamEvent } from '../ai/llm-provider';
import { ChatEngine, type AnswerInput } from './chat.engine';
import { PromptBuilder } from './prompt-builder';

import type { VectorRepository } from '../database/vector.repository';
import type { BotSettings, ChatRepository } from './chat.repository';

const QUESTION = 'How much is a check-up?';
const hit = (documentId: string, score: number, content = 'Check-up: 300 EGP.') => ({
  chunkId: `chunk-${documentId}-${score}`,
  documentId,
  content,
  score,
});

function setup(
  options: {
    bot?: BotSettings | null;
    conversationExists?: boolean;
    hits?: ReturnType<typeof hit>[];
    names?: Record<string, string>;
    llm?: LlmProvider;
  } = {},
) {
  const repository = {
    findBot: jest
      .fn()
      .mockResolvedValue(
        options.bot === undefined
          ? { id: 'bot-1', similarityThreshold: 0.7, fallbackMode: 'ASK_EMAIL' }
          : options.bot,
      ),
    conversationExists: jest.fn().mockResolvedValue(options.conversationExists ?? true),
    recentMessages: jest.fn().mockResolvedValue([
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello!' },
    ]),
    documentNames: jest
      .fn()
      .mockResolvedValue(
        new Map(Object.entries(options.names ?? { prices: 'prices-2026.pdf', faq: 'faq.txt' })),
      ),
    recordQuestion: jest.fn().mockResolvedValue({ conversationId: 'conv-1', messageId: 'q-1' }),
    recordAnswer: jest.fn().mockResolvedValue({ messageId: 'a-1' }),
  };
  const vectors = {
    searchSimilar: jest
      .fn()
      .mockResolvedValue(options.hits ?? [hit('prices', 0.91), hit('faq', 0.6, 'Open at 10.')]),
  };
  const fake = new FakeAiProvider();
  const embed = jest.spyOn(fake, 'embed');
  const llm = options.llm ?? fake;
  const stream = jest.spyOn(llm, 'stream');
  const engine = new ChatEngine(
    repository as unknown as ChatRepository,
    vectors as unknown as VectorRepository,
    new PromptBuilder(),
    fake,
    llm,
  );
  return { engine, repository, vectors, embed, stream };
}

const input = (overrides: Partial<AnswerInput> = {}): AnswerInput => ({
  workspaceId: 'ws-1',
  question: QUESTION,
  source: 'PLAYGROUND',
  ...overrides,
});

async function collect(events: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const names = (events: ChatEvent[]) => events.map((event) => event.event);
const tokens = (events: ChatEvent[]) =>
  events.flatMap((event) => (event.event === 'token' ? [event.data.text] : [])).join('');

/** An LLM whose stream yields the given pieces, then optionally throws. */
function scriptedLlm(pieces: string[], error?: Error): LlmProvider {
  return {
    name: 'scripted',
    async *stream(): AsyncGenerator<LlmStreamEvent> {
      for (const text of pieces) {
        await Promise.resolve();
        yield { type: 'text', text };
      }
      if (error) throw error;
    },
  };
}

describe('ChatEngine', () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('before streaming', () => {
    it.each(['   ', 'x'.repeat(1001)])('rejects an invalid question %#', async (question) => {
      const { engine, repository } = setup();

      await expect(engine.answer(input({ question }))).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.findBot).not.toHaveBeenCalled();
    });

    it('returns 404 when the workspace has no such bot', async () => {
      const { engine, repository } = setup({ bot: null });

      await expect(engine.answer(input({ botId: 'other' }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.findBot).toHaveBeenCalledWith('ws-1', 'other');
    });

    it('returns 404 for a conversation of another workspace or bot', async () => {
      const { engine, repository } = setup({ conversationExists: false });

      await expect(engine.answer(input({ conversationId: 'conv-x' }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.conversationExists).toHaveBeenCalledWith('ws-1', 'bot-1', 'conv-x');
      expect(repository.recordQuestion).not.toHaveBeenCalled();
    });

    it('stores the normalised question in a new conversation', async () => {
      const { engine, repository } = setup();

      const chat = await engine.answer(input({ question: ' How much\u0000 is a check-up? ' }));

      expect(chat).toMatchObject({ conversationId: 'conv-1', language: 'en' });
      expect(repository.recentMessages).not.toHaveBeenCalled();
      expect(repository.recordQuestion).toHaveBeenCalledWith({
        workspaceId: 'ws-1',
        botId: 'bot-1',
        source: 'PLAYGROUND',
        language: 'EN',
        content: QUESTION,
      });
    });

    it('continues an existing conversation with its history', async () => {
      const { engine, repository, stream } = setup();

      const chat = await engine.answer(
        input({ conversationId: 'conv-1', visitorId: 'v-1', source: 'WIDGET' }),
      );
      await collect(chat.events);

      expect(repository.recentMessages).toHaveBeenCalledWith('ws-1', 'conv-1', 4);
      expect(repository.recordQuestion).toHaveBeenCalledWith(
        expect.objectContaining({ conversationId: 'conv-1', visitorId: 'v-1', source: 'WIDGET' }),
      );
      const request = stream.mock.calls[0]?.[0];
      expect(request?.messages.slice(0, 2)).toEqual([
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello!' },
      ]);
    });
  });

  describe('answering', () => {
    it('streams meta, debug, tokens, sources and done, and stores the answer', async () => {
      const { engine, repository, vectors, embed } = setup();

      const events = await collect((await engine.answer(input({ debug: true }))).events);

      expect(names(events)[0]).toBe('meta');
      expect(names(events)[1]).toBe('debug');
      expect(names(events).slice(-2)).toEqual(['sources', 'done']);
      expect(events[0]).toEqual({
        event: 'meta',
        data: { conversationId: 'conv-1', language: 'en' },
      });
      expect(tokens(events)).toBe('According to prices-2026.pdf: Check-up: 300 EGP.');
      expect(events.at(-2)).toEqual({
        event: 'sources',
        data: [{ documentId: 'prices', documentName: 'prices-2026.pdf', score: 0.91 }],
      });
      expect(events.at(-1)).toEqual({
        event: 'done',
        data: { messageId: 'a-1', fallback: false, askEmail: false },
      });

      expect(embed).toHaveBeenCalledWith([QUESTION], {
        task: 'query',
        signal: expect.any(AbortSignal) as AbortSignal,
      });
      expect(vectors.searchSimilar).toHaveBeenCalledWith('ws-1', expect.any(Array), 5);
      expect(repository.documentNames).toHaveBeenCalledWith('ws-1', ['prices', 'faq']);
      expect(repository.recordAnswer).toHaveBeenCalledWith({
        workspaceId: 'ws-1',
        conversationId: 'conv-1',
        language: 'EN',
        content: 'According to prices-2026.pdf: Check-up: 300 EGP.',
        fallback: false,
        sources: [
          {
            documentId: 'prices',
            documentName: 'prices-2026.pdf',
            chunkId: 'chunk-prices-0.91',
            score: 0.91,
          },
        ],
        retrieval: [
          { chunkId: 'chunk-prices-0.91', documentId: 'prices', score: 0.91 },
          { chunkId: 'chunk-faq-0.6', documentId: 'faq', score: 0.6 },
        ],
        latencyMs: expect.any(Number) as number,
      });
    });

    it('omits the debug event unless asked for', async () => {
      const { engine } = setup();

      const events = await collect((await engine.answer(input())).events);

      expect(names(events)).not.toContain('debug');
    });

    it('answers an Arabic question in Arabic', async () => {
      const { engine, repository } = setup();

      const chat = await engine.answer(input({ question: 'الكشف بكام؟' }));
      const events = await collect(chat.events);

      expect(chat.language).toBe('ar');
      expect(tokens(events).startsWith('حسب prices-2026.pdf:')).toBe(true);
      expect(repository.recordAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'AR' }),
      );
    });

    it('logs metrics but never the question or answer text', async () => {
      const { engine } = setup();

      await collect((await engine.answer(input())).events);

      const logged = JSON.stringify(log.mock.calls);
      expect(logged).toContain('"topScore":0.91');
      expect(logged).toContain('"outputTokens"');
      expect(logged).not.toContain('check-up');
      expect(logged).not.toContain('300 EGP');
    });

    it('drops chunks of a document deleted after the search', async () => {
      const { engine, repository } = setup({ names: { faq: 'faq.txt' } });

      const events = await collect((await engine.answer(input({ debug: true }))).events);

      const debug = events.find((event) => event.event === 'debug');
      expect(debug?.event === 'debug' && debug.data.chunks.map((c) => c.documentId)).toEqual([
        'faq',
      ]);
      // The remaining chunk (0.6) is below the threshold: fallback.
      expect(repository.recordAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ fallback: true }),
      );
    });
  });

  describe('fallback', () => {
    it('answers below the threshold without calling the model', async () => {
      const { engine, repository, stream } = setup({ hits: [hit('prices', 0.69)] });

      const events = await collect((await engine.answer(input())).events);

      expect(stream).not.toHaveBeenCalled();
      expect(names(events)).toEqual(['meta', 'token', 'sources', 'done']);
      expect(tokens(events)).toBe(
        "I couldn't find that in our documents. Leave your email and the team will get back to you.",
      );
      expect(events.at(-2)).toEqual({ event: 'sources', data: [] });
      expect(events.at(-1)).toEqual({
        event: 'done',
        data: { messageId: 'a-1', fallback: true, askEmail: true },
      });
      expect(repository.recordAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ fallback: true, sources: [] }),
      );
    });

    it('does not ask for an email in SAY_ONLY mode, in Arabic', async () => {
      const { engine } = setup({
        hits: [],
        bot: { id: 'bot-1', similarityThreshold: 0.7, fallbackMode: 'SAY_ONLY' },
      });

      const events = await collect(
        (await engine.answer(input({ question: 'بتعملوا زراعة شعر؟' }))).events,
      );

      expect(tokens(events)).toBe('مش لاقي المعلومة دي في ملفاتنا.');
      expect(events.at(-1)).toEqual({
        event: 'done',
        data: { messageId: 'a-1', fallback: true, askEmail: false },
      });
    });

    it('turns a [[NO_ANSWER]] reply into the fallback without streaming the marker', async () => {
      const { engine, repository } = setup({ llm: scriptedLlm([' [[NO_', 'ANSWER]]']) });

      const events = await collect((await engine.answer(input())).events);

      expect(tokens(events)).not.toContain('NO_ANSWER');
      expect(tokens(events)).toContain("I couldn't find that");
      expect(events.at(-1)).toMatchObject({ event: 'done', data: { fallback: true } });
      expect(repository.recordAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ fallback: true }),
      );
    });
  });

  describe('failures', () => {
    it.each([
      ['rate limited model', new LlmError('429', 'rate_limited'), 'RATE_LIMITED'],
      ['unavailable model', new LlmError('500', 'unavailable'), 'AI_UNAVAILABLE'],
      ['unexpected error', new Error('boom'), 'AI_UNAVAILABLE'],
    ])(
      'ends with an error event for a %s, keeping the partial answer unsaved',
      async (_l, error, code) => {
        const { engine, repository } = setup({ llm: scriptedLlm(['Part'], error) });

        const events = await collect((await engine.answer(input())).events);

        expect(names(events)).toEqual(['meta', 'token', 'error']);
        expect(events.at(-1)).toEqual({ event: 'error', data: { code } });
        expect(repository.recordAnswer).not.toHaveBeenCalled();
      },
    );

    it('reports an embedding failure as AI_UNAVAILABLE', async () => {
      const { engine, embed } = setup();
      embed.mockRejectedValueOnce(new EmbeddingError('quota', true));

      const events = await collect((await engine.answer(input())).events);

      expect(events.at(-1)).toEqual({ event: 'error', data: { code: 'AI_UNAVAILABLE' } });
    });

    it('reports a provider that returns no vector as AI_UNAVAILABLE', async () => {
      const { engine, embed } = setup();
      embed.mockResolvedValueOnce([]);

      const events = await collect((await engine.answer(input())).events);

      expect(events.at(-1)).toEqual({ event: 'error', data: { code: 'AI_UNAVAILABLE' } });
    });

    it('stops quietly when the client disconnected', async () => {
      const controller = new AbortController();
      const llm: LlmProvider = {
        name: 'slow',
        // eslint-disable-next-line require-yield -- fails on abort before any piece.
        async *stream(_request, options): AsyncGenerator<LlmStreamEvent> {
          controller.abort(new Error('client gone'));
          await Promise.resolve();
          options?.signal?.throwIfAborted();
        },
      };
      const { engine, repository } = setup({ llm });

      const events = await collect(
        (await engine.answer(input({ signal: controller.signal }))).events,
      );

      expect(names(events)).toEqual(['meta']);
      expect(repository.recordAnswer).not.toHaveBeenCalled();
    });
  });
});
