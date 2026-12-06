import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  ChatErrorCode,
  type ChatEvent,
  type ChatLanguage,
  ChatMessageSchema,
} from '@docubot/shared';

import { EMBEDDING_PROVIDER, LLM_PROVIDER } from '../ai/ai.providers';
import { type EmbeddingProvider } from '../ai/embedding-provider';
import { detectLanguage } from '../ai/language';
import { LlmError, type LlmProvider, type LlmUsage } from '../ai/llm-provider';
import { VectorRepository } from '../database/vector.repository';
import { type ConversationSource, type FallbackMode } from '../generated/prisma/client';
import { ChatRepository } from './chat.repository';
import { fallbackMessage } from './fallback';
import { NoAnswerFilter } from './no-answer-filter';
import { HISTORY_LIMIT, PromptBuilder } from './prompt-builder';
import {
  canAnswer,
  type Citation,
  citations,
  debugDetails,
  retrievalRecord,
  type ScoredChunk,
  TOP_K,
} from './retrieval';

/** Budget for embedding the question; the provider's own retries stop when it runs out. */
export const QUERY_EMBEDDING_TIMEOUT_MS = 15_000;

export interface AnswerInput {
  /** Tenant of the caller — from the verified session or the bot's public key, never the body. */
  workspaceId: string;
  /** Bot answering; must belong to `workspaceId`. Defaults to the workspace's bot. */
  botId?: string;
  /** Continue this conversation (must belong to the workspace and bot), or start a new one. */
  conversationId?: string;
  /** Raw question; validated and normalised here. */
  question: string;
  source: ConversationSource;
  visitorId?: string;
  /** Emit the `debug` event with top-k retrieval details (Playground only). */
  debug?: boolean;
  /** Aborted when the client disconnects. */
  signal?: AbortSignal;
}

/** A started answer: the ids the client needs, and the events to stream. */
export interface ChatStream {
  conversationId: string;
  language: ChatLanguage;
  events: AsyncIterable<ChatEvent>;
}

interface RunContext {
  workspaceId: string;
  conversationId: string;
  question: string;
  language: ChatLanguage;
  threshold: number;
  fallbackMode: FallbackMode;
  history: Awaited<ReturnType<ChatRepository['recentMessages']>>;
  debug: boolean;
  signal: AbortSignal;
  startedAt: number;
}

/** Per-answer metrics for the structured log. Never contains question or answer text. */
interface AnswerMetrics {
  topScore: number | null;
  fallback: boolean;
  llmCalled: boolean;
  ttftMs: number | null;
  usage: LlmUsage | null;
}

/** The Prisma `Language` value of an answer language. */
const dbLanguage = (language: ChatLanguage): 'EN' | 'AR' => (language === 'ar' ? 'AR' : 'EN');

/**
 * The RAG chat engine shared by the Playground and the public widget: validate → detect
 * language → embed the question → retrieve the workspace's top-k chunks → threshold →
 * grounded, streamed answer with citations → persist.
 *
 * Everything that can be rejected with an HTTP status (bad input, unknown bot or conversation)
 * happens in {@link answer} before the first byte of the stream; failures after that become an
 * SSE `error` event with a safe code. Nothing is kept in memory between requests: history,
 * conversation and status all live in Postgres, so any serverless instance can answer.
 */
@Injectable()
export class ChatEngine {
  private readonly logger = new Logger(ChatEngine.name);

  constructor(
    private readonly repository: ChatRepository,
    private readonly vectors: VectorRepository,
    private readonly prompts: PromptBuilder,
    @Inject(EMBEDDING_PROVIDER) private readonly embedder: EmbeddingProvider,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  /**
   * Validates the question, resolves bot and conversation, stores the question and returns the
   * event stream of the answer.
   *
   * @throws BadRequestException for an empty or over-long question (after normalisation).
   * @throws NotFoundException when the bot or conversation is not in the workspace.
   */
  async answer(input: AnswerInput): Promise<ChatStream> {
    const startedAt = Date.now();
    const parsed = ChatMessageSchema.safeParse(input.question);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid message');
    }
    const question = parsed.data;

    const bot = await this.repository.findBot(input.workspaceId, input.botId);
    if (!bot) {
      throw new NotFoundException('Bot not found');
    }
    // Security: a conversation id from the client is only accepted when it belongs to this
    // tenant and bot; otherwise 404, which does not reveal whether it exists elsewhere.
    if (
      input.conversationId !== undefined &&
      !(await this.repository.conversationExists(input.workspaceId, bot.id, input.conversationId))
    ) {
      throw new NotFoundException('Conversation not found');
    }

    const language = detectLanguage(question);
    const history =
      input.conversationId === undefined
        ? []
        : await this.repository.recentMessages(
            input.workspaceId,
            input.conversationId,
            HISTORY_LIMIT,
          );
    const { conversationId } = await this.repository.recordQuestion({
      workspaceId: input.workspaceId,
      botId: bot.id,
      ...(input.conversationId === undefined ? {} : { conversationId: input.conversationId }),
      source: input.source,
      ...(input.visitorId === undefined ? {} : { visitorId: input.visitorId }),
      language: dbLanguage(language),
      content: question,
    });

    return {
      conversationId,
      language,
      events: this.run({
        workspaceId: input.workspaceId,
        conversationId,
        question,
        language,
        threshold: bot.similarityThreshold,
        fallbackMode: bot.fallbackMode,
        history,
        debug: input.debug ?? false,
        signal: input.signal ?? new AbortController().signal,
        startedAt,
      }),
    };
  }

  private async *run(ctx: RunContext): AsyncGenerator<ChatEvent> {
    const metrics: AnswerMetrics = {
      topScore: null,
      fallback: false,
      llmCalled: false,
      ttftMs: null,
      usage: null,
    };
    yield { event: 'meta', data: { conversationId: ctx.conversationId, language: ctx.language } };
    try {
      const chunks = await this.retrieve(ctx);
      metrics.topScore = chunks[0]?.score ?? null;
      if (ctx.debug) {
        yield { event: 'debug', data: debugDetails(chunks, ctx.threshold) };
      }

      // Below the threshold the model is never called: no context, no answer to invent.
      if (!canAnswer(chunks, ctx.threshold)) {
        metrics.fallback = true;
        yield* this.fallback(ctx, chunks, metrics);
        return;
      }

      const request = this.prompts.build({
        question: ctx.question,
        language: ctx.language,
        chunks,
        history: ctx.history,
      });
      const filter = new NoAnswerFilter();
      metrics.llmCalled = true;
      for await (const event of this.llm.stream(request, { signal: ctx.signal })) {
        if (event.type === 'usage') {
          metrics.usage = event.usage;
          continue;
        }
        const text = filter.push(event.text);
        if (text !== '') {
          metrics.ttftMs ??= Date.now() - ctx.startedAt;
          yield { event: 'token', data: { text } };
        }
      }

      const { noAnswer, answer } = filter.end();
      if (noAnswer) {
        metrics.fallback = true;
        yield* this.fallback(ctx, chunks, metrics);
        return;
      }
      const sources = citations(chunks, ctx.threshold);
      yield { event: 'sources', data: sources.map(publicSource) };
      const { messageId } = await this.repository.recordAnswer({
        workspaceId: ctx.workspaceId,
        conversationId: ctx.conversationId,
        language: dbLanguage(ctx.language),
        content: answer,
        fallback: false,
        sources: sources.map((source) => ({ ...source })),
        retrieval: retrievalRecord(chunks),
        latencyMs: Date.now() - ctx.startedAt,
      });
      this.logAnswer(ctx, metrics);
      yield { event: 'done', data: { messageId, fallback: false, askEmail: false } };
    } catch (error) {
      if (ctx.signal.aborted) {
        this.logger.log(
          { workspaceId: ctx.workspaceId, conversationId: ctx.conversationId },
          'Chat answer aborted: client disconnected',
        );
        return;
      }
      const code =
        error instanceof LlmError && error.kind === 'rate_limited'
          ? ChatErrorCode.RATE_LIMITED
          : ChatErrorCode.AI_UNAVAILABLE;
      this.logger.warn(
        {
          workspaceId: ctx.workspaceId,
          conversationId: ctx.conversationId,
          code,
          err: error,
          latencyMs: Date.now() - ctx.startedAt,
        },
        'Chat answer failed',
      );
      yield { event: 'error', data: { code } };
    }
  }

  /** Embeds the question and returns the workspace's top-k chunks with document names. */
  private async retrieve(ctx: RunContext): Promise<ScoredChunk[]> {
    const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(QUERY_EMBEDDING_TIMEOUT_MS)]);
    const [embedding] = await this.embedder.embed([ctx.question], { task: 'query', signal });
    if (!embedding) {
      throw new Error('Embedding provider returned no vector');
    }
    // Security: retrieval is scoped to the caller's workspace (never a client-supplied id).
    const hits = await this.vectors.searchSimilar(ctx.workspaceId, embedding, TOP_K);
    const names = await this.repository.documentNames(ctx.workspaceId, [
      ...new Set(hits.map((hit) => hit.documentId)),
    ]);
    // A document deleted between search and lookup is dropped rather than cited without a name.
    return hits.flatMap((hit) => {
      const documentName = names.get(hit.documentId);
      return documentName === undefined ? [] : [{ ...hit, documentName }];
    });
  }

  private async *fallback(
    ctx: RunContext,
    chunks: readonly ScoredChunk[],
    metrics: AnswerMetrics,
  ): AsyncGenerator<ChatEvent> {
    const askEmail = ctx.fallbackMode === 'ASK_EMAIL';
    const text = fallbackMessage(ctx.language, ctx.fallbackMode);
    metrics.ttftMs = Date.now() - ctx.startedAt;
    yield { event: 'token', data: { text } };
    yield { event: 'sources', data: [] };
    const { messageId } = await this.repository.recordAnswer({
      workspaceId: ctx.workspaceId,
      conversationId: ctx.conversationId,
      language: dbLanguage(ctx.language),
      content: text,
      fallback: true,
      sources: [],
      retrieval: retrievalRecord(chunks),
      latencyMs: Date.now() - ctx.startedAt,
    });
    this.logAnswer(ctx, metrics);
    yield { event: 'done', data: { messageId, fallback: true, askEmail } };
  }

  /** One structured line per answer (Observability): ids, scores, timings, token counts — no text. */
  private logAnswer(ctx: RunContext, metrics: AnswerMetrics): void {
    this.logger.log(
      {
        workspaceId: ctx.workspaceId,
        conversationId: ctx.conversationId,
        language: ctx.language,
        topScore: metrics.topScore,
        fallback: metrics.fallback,
        llmCalled: metrics.llmCalled,
        ttftMs: metrics.ttftMs,
        latencyMs: Date.now() - ctx.startedAt,
        inputTokens: metrics.usage?.inputTokens ?? null,
        outputTokens: metrics.usage?.outputTokens ?? null,
        provider: this.llm.name,
      },
      'Chat answer',
    );
  }
}

/** The citation fields clients see (the chunk id stays server-side). */
function publicSource({ documentId, documentName, score }: Citation) {
  return { documentId, documentName, score };
}
