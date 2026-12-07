import { ChangePasswordSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class ChangePasswordDto extends createZodDto(ChangePasswordSchema) {}
