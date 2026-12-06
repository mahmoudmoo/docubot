import { type CreateTextDocument, CreateTextDocumentSchema } from '@docubot/shared';

/**
 * Body of `POST /documents/text`. The schema is a union (FAQ **or** free text), and a class
 * cannot extend a union type, so this carries only the schema the global `ZodValidationPipe`
 * looks for (see `createZodDto`); `validBody` gives the validated value its real type.
 */
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a type carrier, like createZodDto.
export class CreateTextDocumentDto {
  static readonly schema = CreateTextDocumentSchema;
}

/** The body after the pipe validated it against {@link CreateTextDocumentDto.schema}. */
export function validBody(body: CreateTextDocumentDto): CreateTextDocument {
  return body as unknown as CreateTextDocument;
}
