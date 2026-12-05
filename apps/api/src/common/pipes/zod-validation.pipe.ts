import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

import { ErrorCode } from '@docubot/shared';

import { isZodDto } from '../validation/zod-dto';

/**
 * Global pipe: validates every `@Body()`, `@Query()` and `@Param()` whose type
 * is a Zod DTO (see `createZodDto`). Unknown keys are stripped by Zod's default
 * object behaviour, so clients cannot smuggle extra fields (mass assignment).
 * Parameters without a Zod DTO pass through untouched.
 *
 * @throws BadRequestException with code `VALIDATION_ERROR` and per-field details.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom' || !isZodDto(metadata.metatype)) {
      return value;
    }

    const result = metadata.metatype.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid request',
        details: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}
