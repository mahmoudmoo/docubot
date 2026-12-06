import { WidgetChatRequestSchema, WidgetFeedbackRequestSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class WidgetChatDto extends createZodDto(WidgetChatRequestSchema) {}
export class WidgetFeedbackDto extends createZodDto(WidgetFeedbackRequestSchema) {}
