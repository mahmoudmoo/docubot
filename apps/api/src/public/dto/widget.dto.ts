import {
  WidgetChatRequestSchema,
  WidgetFeedbackRequestSchema,
  WidgetLeadRequestSchema,
} from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class WidgetChatDto extends createZodDto(WidgetChatRequestSchema) {}
export class WidgetFeedbackDto extends createZodDto(WidgetFeedbackRequestSchema) {}
export class WidgetLeadDto extends createZodDto(WidgetLeadRequestSchema) {}
