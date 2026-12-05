import { z } from 'zod';

import { createZodDto, isZodDto } from './zod-dto';

describe('createZodDto', () => {
  it('exposes the schema as a static property', () => {
    const schema = z.object({ name: z.string() });

    expect(createZodDto(schema).schema).toBe(schema);
  });
});

describe('isZodDto', () => {
  class Plain {
    value = 1;
  }

  it('recognises Zod DTO classes only', () => {
    expect(isZodDto(createZodDto(z.string()))).toBe(true);
    expect(isZodDto(String)).toBe(false);
    expect(isZodDto(Plain)).toBe(false);
    expect(isZodDto(undefined)).toBe(false);
    expect(isZodDto(Object.assign(() => undefined, { schema: {} }))).toBe(false);
  });
});
