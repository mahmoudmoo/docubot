import { OnboardingProgressSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class OnboardingProgressDto extends createZodDto(OnboardingProgressSchema) {}
