/** One turn of the conversation sent to the model. */
export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * A fully built prompt. `system` holds the instructions; `messages` the conversation, ending
 * with the user turn that carries the delimited context and the question (see PromptBuilder).
 */
export interface LlmRequest {
  system: string;
  messages: readonly LlmMessage[];
}

export interface LlmStreamOptions {
  /** Aborts generation, e.g. when the visitor closed the connection. */
  signal?: AbortSignal;
}

/** Token counts reported by the provider, for logs and cost tracking. */
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** What a stream yields: answer text pieces, and usage once the provider reports it. */
export type LlmStreamEvent = { type: 'text'; text: string } | { type: 'usage'; usage: LlmUsage };

/** Why generation failed, in terms the chat transport can map to a safe client code. */
export type LlmErrorKind = 'rate_limited' | 'unavailable';

/**
 * The provider could not generate an answer. The message never contains the prompt, the API
 * key or the provider's response body.
 */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: LlmErrorKind,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'LlmError';
  }
}

/**
 * Generates a grounded answer as a stream. Implemented by the real Gemini provider and by
 * {@link FakeAiProvider} for tests, local dev and CI, so no test ever calls a paid API.
 */
export interface LlmProvider {
  /** Short provider name for structured logs (`gemini`, `fake`). */
  readonly name: string;
  /**
   * Streams the answer; joining the `text` events gives the full answer.
   *
   * @throws LlmError when the provider fails; the abort reason when `signal` aborts.
   */
  stream(request: LlmRequest, options?: LlmStreamOptions): AsyncIterable<LlmStreamEvent>;
}
