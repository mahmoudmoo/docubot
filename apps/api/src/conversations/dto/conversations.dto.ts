import { ListConversationsQuerySchema, MessageFeedbackRequestSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class ListConversationsQueryDto extends createZodDto(ListConversationsQuerySchema) {}
export class MessageFeedbackDto extends createZodDto(MessageFeedbackRequestSchema) {}
