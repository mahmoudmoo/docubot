import { StatsOverviewQuerySchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class StatsOverviewQueryDto extends createZodDto(StatsOverviewQuerySchema) {}
