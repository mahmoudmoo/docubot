import { z } from 'zod';

import { ChatLanguageSchema, ChatSourceSchema } from './chat';

/** Default and maximum page size of `GET /conversations`. */
export const CONVERSATIONS_DEFAULT_LIMIT = 20;
export const CONVERSATIONS_MAX_LIMIT = 50;

/** Rating of an assistant answer. `NONE` removes a previous rating. */
export const FeedbackSchema = z.enum(['UP', 'DOWN', 'NONE']);
export type Feedback = z.infer<typeof FeedbackSchema>;

/** Body of `PATCH /messages/:id/feedback`. */
export const MessageFeedbackRequestSchema = z.strictObject({ feedback: FeedbackSchema });
export type MessageFeedbackRequest = z.infer<typeof MessageFeedbackRequestSchema>;

export const ConversationFilterSchema = z.enum(['all', 'unanswered', 'negative']);
export type ConversationFilter = z.infer<typeof ConversationFilterSchema>;

/** Query of `GET /conversations`. `cursor` is opaque: pass back the previous `nextCursor`. */
export const ListConversationsQuerySchema = z.object({
  filter: ConversationFilterSchema.default('all'),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(CONVERSATIONS_MAX_LIMIT)
    .default(CONVERSATIONS_DEFAULT_LIMIT),
});
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>;

export const ConversationStatusSchema = z.enum(['ANSWERED', 'UNANSWERED']);
export const ConversationSourceSchema = z.enum(['PLAYGROUND', 'WIDGET']);

export const ConversationSummarySchema = z.object({
  id: z.string().min(1),
  /** Per-workspace sequence number. */
  number: z.number().int(),
  /** `#` + `number`, e.g. `#1042`. */
  displayNumber: z.string(),
  firstQuestion: z.string(),
  language: ChatLanguageSchema.nullable(),
  status: ConversationStatusSchema,
  hasNegativeFeedback: z.boolean(),
  source: ConversationSourceSchema,
  leadEmail: z.string().nullable(),
  lastMessageAt: z.string(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

export const ConversationListSchema = z.object({
  items: z.array(ConversationSummarySchema),
  nextCursor: z.string().nullable(),
});
export type ConversationList = z.infer<typeof ConversationListSchema>;

/** Response of `GET /conversations/counts`: how many conversations each filter chip would list. */
export const ConversationCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  unanswered: z.number().int().nonnegative(),
  negative: z.number().int().nonnegative(),
});
export type ConversationCounts = z.infer<typeof ConversationCountsSchema>;

export const ConversationMessageSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1),
  role: z.enum(['USER', 'ASSISTANT']),
  content: z.string(),
  language: ChatLanguageSchema.nullable(),
  fallback: z.boolean(),
  sources: z.array(ChatSourceSchema),
  feedback: FeedbackSchema,
  createdAt: z.string(),
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

/** Response of `GET /conversations/:id`: the summary plus every message, oldest first. */
export const ConversationDetailSchema = ConversationSummarySchema.extend({
  messages: z.array(ConversationMessageSchema),
});
export type ConversationDetail = z.infer<typeof ConversationDetailSchema>;
