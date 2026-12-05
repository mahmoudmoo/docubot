import { SignupSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class SignupDto extends createZodDto(SignupSchema) {}
