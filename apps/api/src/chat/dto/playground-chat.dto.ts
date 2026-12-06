import { PlaygroundChatRequestSchema } from '@docubot/shared';

import { createZodDto } from '../../common/validation/zod-dto';

/** Body of `POST /chat/playground`: `{ conversationId?, message }`, validated by the global pipe. */
export class PlaygroundChatDto extends createZodDto(PlaygroundChatRequestSchema) {}
