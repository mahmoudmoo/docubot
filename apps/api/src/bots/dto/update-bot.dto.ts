import { UpdateBotSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class UpdateBotDto extends createZodDto(UpdateBotSchema) {}
