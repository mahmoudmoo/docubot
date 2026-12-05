import { ListDocumentsQuerySchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class ListDocumentsQueryDto extends createZodDto(ListDocumentsQuerySchema) {}
