import { z } from 'zod';

import { ChatMessageSchema } from './chat';
import { FeedbackSchema } from './conversations';

/** Largest JSON body the public widget endpoints accept (bytes). */
export const WIDGET_MAX_BODY_BYTES = 8 * 1024;

/** Messages per visitor (visitorId + IP) per minute. */
export const WIDGET_VISITOR_PER_MINUTE = 20;
/** Messages per visitor (visitorId + IP) per day. */
export const WIDGET_VISITOR_PER_DAY = 200;
/** Default messages per bot per day; the API reads the real value from `WIDGET_BOT_DAILY_LIMIT`. */
export const WIDGET_BOT_PER_DAY_DEFAULT = 2000;

/** Error codes only the public widget API returns. */
export const WidgetErrorCode = {
  /** The page's `Origin` is missing or not in the bot's allowed domains. */
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  /** The request body is larger than `WIDGET_MAX_BODY_BYTES`. */
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
} as const;

/** A widget visitor: a random v4 UUID the widget keeps in the host page's `localStorage`. */
export const VisitorIdSchema = z.uuid({ error: 'Invalid visitor id' });

const ConversationIdSchema = z.string().regex(/^[a-z0-9]{20,32}$/, {
  error: 'Invalid conversation id',
});

/** Body of `POST /public/bots/:publicKey/chat`. */
export const WidgetChatRequestSchema = z.object({
  visitorId: VisitorIdSchema,
  conversationId: ConversationIdSchema.optional(),
  message: ChatMessageSchema,
});
export type WidgetChatRequest = z.infer<typeof WidgetChatRequestSchema>;

/** Body of `PATCH /public/bots/:publicKey/messages/:messageId/feedback`. */
export const WidgetFeedbackRequestSchema = z.object({
  visitorId: VisitorIdSchema,
  feedback: FeedbackSchema,
});
export type WidgetFeedbackRequest = z.infer<typeof WidgetFeedbackRequestSchema>;

/** Response of the feedback endpoint: nothing but the stored rating. */
export const WidgetFeedbackResponseSchema = z.object({
  messageId: z.string(),
  feedback: FeedbackSchema,
});
export type WidgetFeedbackResponse = z.infer<typeof WidgetFeedbackResponseSchema>;

/** Widget UI language preference of the workspace (`auto` = follow the page / visitor). */
export const WidgetLanguageSchema = z.enum(['auto', 'en', 'ar']);
export type WidgetLanguage = z.infer<typeof WidgetLanguageSchema>;

/**
 * `GET /public/bots/:publicKey/config`. Strict on purpose: this is all a visitor's browser may
 * learn about a bot — no ids, allowed domains, threshold, owner or workspace internals.
 */
export const WidgetConfigSchema = z.strictObject({
  name: z.string(),
  /** Display name of the business ("Answers from <businessName>'s documents"). */
  businessName: z.string(),
  welcomeMessage: z.string(),
  color: z.string(),
  suggestedQuestions: z.array(z.string()),
  language: WidgetLanguageSchema,
});
export type WidgetConfig = z.infer<typeof WidgetConfigSchema>;
