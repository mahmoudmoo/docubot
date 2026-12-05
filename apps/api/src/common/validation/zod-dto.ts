import type { z } from 'zod';

/** A DTO class that carries the Zod schema the global pipe validates against. */
export interface ZodDtoClass<S extends z.ZodType = z.ZodType> {
  new (): z.infer<S>;
  readonly schema: S;
}

/**
 * Turns a shared Zod schema into a class usable as a Nest parameter type, so
 * `@Body() body: CreateThingDto` is validated by `ZodValidationPipe` with no
 * per-route pipe wiring. A constructor (not a plain object) is required because
 * Nest hands pipes the parameter's constructor as `metatype`.
 */
export function createZodDto<S extends z.ZodType>(schema: S): ZodDtoClass<S> {
  function ZodDto(): void {
    // Never instantiated: only used as a type carrier for the schema.
  }
  return Object.assign(ZodDto, { schema }) as unknown as ZodDtoClass<S>;
}

export function isZodDto(metatype: unknown): metatype is ZodDtoClass {
  return (
    typeof metatype === 'function' &&
    'schema' in metatype &&
    typeof (metatype as { schema?: { safeParse?: unknown } }).schema?.safeParse === 'function'
  );
}
