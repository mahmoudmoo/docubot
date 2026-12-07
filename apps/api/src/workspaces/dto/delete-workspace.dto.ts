import { DeleteWorkspaceSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class DeleteWorkspaceDto extends createZodDto(DeleteWorkspaceSchema) {}
