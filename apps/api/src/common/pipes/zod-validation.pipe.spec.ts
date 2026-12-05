import { type ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { z } from 'zod';

import { createZodDto } from '../validation/zod-dto';
import { ZodValidationPipe } from './zod-validation.pipe';

class CreateBotDto extends createZodDto(
  z.object({ name: z.string().min(2), language: z.enum(['en', 'ar']) }),
) {}

const bodyMeta: ArgumentMetadata = { type: 'body', metatype: CreateBotDto };

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe();

  it('returns the parsed value for valid input', () => {
    expect(pipe.transform({ name: 'Support', language: 'ar' }, bodyMeta)).toEqual({
      name: 'Support',
      language: 'ar',
    });
  });

  it('strips unknown keys', () => {
    expect(
      pipe.transform({ name: 'Support', language: 'en', workspaceId: 'other' }, bodyMeta),
    ).toEqual({
      name: 'Support',
      language: 'en',
    });
  });

  it('throws VALIDATION_ERROR with per-field details for invalid input', () => {
    let thrown: unknown;
    try {
      pipe.transform({ name: 'x', language: 'fr' }, bodyMeta);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(BadRequestException);
    expect((thrown as BadRequestException).getResponse()).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request',
      details: [
        { path: 'name', message: expect.any(String) as unknown },
        { path: 'language', message: expect.any(String) as unknown },
      ],
    });
  });

  it('passes through parameters without a Zod DTO', () => {
    const value = { anything: true };

    expect(pipe.transform(value, { type: 'body', metatype: Object })).toBe(value);
  });

  it('ignores custom parameter decorators', () => {
    const value = { user: 'u1' };

    expect(pipe.transform(value, { type: 'custom', metatype: CreateBotDto })).toBe(value);
  });
});
