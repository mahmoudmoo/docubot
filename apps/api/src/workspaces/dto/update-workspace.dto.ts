import { UpdateWorkspaceSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class UpdateWorkspaceDto extends createZodDto(UpdateWorkspaceSchema) {}
