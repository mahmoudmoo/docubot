import { z } from 'zod';

/** Longest question the bot accepts, after trimming (Standards §10: max input 1 000 chars). */
export const CHAT_MESSAGE_MAX_LENGTH = 1000;

/**
 * C0/C1 control characters except tab and line feed. They carry no meaning in a question and
 * could be used to smuggle invisible text into the prompt or the logs.
 */
// eslint-disable-next-line no-control-regex -- matching control characters is the point.
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

/** Removes control characters (CR becomes a line break) and trims. */
export function normalizeChatMessage(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
}

/** A visitor's question: control characters stripped, trimmed, 1–1 000 characters. */
export const ChatMessageSchema = z
  .string()
  .transform(normalizeChatMessage)
  .pipe(
    z
      .string()
      .min(1, { error: 'Message is required' })
      .max(CHAT_MESSAGE_MAX_LENGTH, {
        error: `Message must be at most ${CHAT_MESSAGE_MAX_LENGTH} characters`,
      }),
  );

/** Body of `POST /chat/playground`. */
export const PlaygroundChatRequestSchema = z.object({
  conversationId: z
    .string()
    .regex(/^[a-z0-9]{20,32}$/, { error: 'Invalid conversation id' })
    .optional(),
  message: ChatMessageSchema,
});

export type PlaygroundChatRequest = z.infer<typeof PlaygroundChatRequestSchema>;

export const ChatLanguageSchema = z.enum(['en', 'ar']);
export type ChatLanguage = z.infer<typeof ChatLanguageSchema>;

/** Codes of the SSE `error` event. Clients translate them; they never contain details. */
export const ChatErrorCode = {
  /** The AI provider is rate limiting us; try again shortly. */
  RATE_LIMITED: 'RATE_LIMITED',
  /** The AI provider failed or timed out (or another server error happened mid-stream). */
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  /** The question was empty or too long after normalisation. */
  INVALID_INPUT: 'INVALID_INPUT',
} as const;

export type ChatErrorCode = (typeof ChatErrorCode)[keyof typeof ChatErrorCode];

/** Payloads of the chat Server-Sent Events, by event name (order: meta, debug?, token*, sources, done). */
export const ChatMetaEventSchema = z.object({
  conversationId: z.string().min(1),
  language: ChatLanguageSchema,
});

export const ChatTokenEventSchema = z.object({ text: z.string() });

export const ChatSourceSchema = z.object({
  documentId: z.string().min(1),
  documentName: z.string(),
  score: z.number(),
});

export const ChatSourcesEventSchema = z.array(ChatSourceSchema);

export const ChatDoneEventSchema = z.object({
  messageId: z.string().min(1),
  fallback: z.boolean(),
  askEmail: z.boolean(),
});

export const ChatErrorEventSchema = z.object({
  code: z.enum([
    ChatErrorCode.RATE_LIMITED,
    ChatErrorCode.AI_UNAVAILABLE,
    ChatErrorCode.INVALID_INPUT,
  ]),
});

/**
 * Default `Bot.similarityThreshold` (the Prisma column default must match). 0.60 since DOC-27:
 * calibrated on real gemini-embedding-001 scores — see docs/ARCHITECTURE.md → Similarity threshold.
 */
export const DEFAULT_SIMILARITY_THRESHOLD = 0.6;

/** Playground-only retrieval details: every top-k chunk, also those below the threshold. */
export const ChatDebugEventSchema = z.object({
  threshold: z.number(),
  chunks: z.array(
    z.object({
      chunkId: z.string(),
      documentId: z.string(),
      documentName: z.string(),
      score: z.number(),
      preview: z.string(),
    }),
  ),
});

export type ChatSource = z.infer<typeof ChatSourceSchema>;
export type ChatMetaEvent = z.infer<typeof ChatMetaEventSchema>;
export type ChatTokenEvent = z.infer<typeof ChatTokenEventSchema>;
export type ChatDoneEvent = z.infer<typeof ChatDoneEventSchema>;
export type ChatErrorEvent = z.infer<typeof ChatErrorEventSchema>;
export type ChatDebugEvent = z.infer<typeof ChatDebugEventSchema>;

/** Every event the chat stream can send, as a discriminated union. */
export type ChatEvent =
  | { event: 'meta'; data: ChatMetaEvent }
  | { event: 'debug'; data: ChatDebugEvent }
  | { event: 'token'; data: ChatTokenEvent }
  | { event: 'sources'; data: ChatSource[] }
  | { event: 'done'; data: ChatDoneEvent }
  | { event: 'error'; data: ChatErrorEvent };
