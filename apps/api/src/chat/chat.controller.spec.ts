import { EventEmitter } from 'node:events';

import { NotFoundException } from '@nestjs/common';

import { type ChatEvent } from '@docubot/shared';

import { ChatController } from './chat.controller';
import { serializeSseEvent } from './sse';

import type { AuthPrincipal } from '../auth/token.service';
import type { ChatService } from './chat.service';
import type { PlaygroundChatDto } from './dto/playground-chat.dto';
import type { Response } from 'express';

const principal: AuthPrincipal = { userId: 'u1', workspaceId: 'ws-1' };
const body: PlaygroundChatDto = Object.assign(Object.create(null) as PlaygroundChatDto, {
  message: 'Hi',
});

/** Just enough of an Express response for the SSE writer. */
function fakeResponse() {
  const res = Object.assign(new EventEmitter(), {
    chunks: [] as string[],
    status: 0,
    writableEnded: false,
    writeHead(status: number) {
      res.status = status;
      return res;
    },
    flushHeaders: () => undefined,
    write(chunk: string) {
      res.chunks.push(chunk);
      return true;
    },
    end() {
      res.writableEnded = true;
      return res;
    },
  });
  return res;
}

describe('ChatController', () => {
  it('starts the answer for the principal workspace and streams its events', async () => {
    const events: ChatEvent[] = [
      { event: 'meta', data: { conversationId: 'c1', language: 'en' } },
      { event: 'done', data: { messageId: 'm1', fallback: false, askEmail: false } },
    ];
    const service = {
      playground: jest.fn().mockResolvedValue({
        conversationId: 'c1',
        language: 'en',
        events: (async function* () {
          await Promise.resolve();
          yield* events;
        })(),
      }),
    };
    const res = fakeResponse();

    await new ChatController(service as unknown as ChatService).playground(
      principal,
      body,
      res as unknown as Response,
    );

    expect(service.playground).toHaveBeenCalledWith('ws-1', body, expect.any(AbortSignal));
    expect(res.status).toBe(200);
    expect(res.chunks).toEqual(events.map(serializeSseEvent));
    expect(res.writableEnded).toBe(true);
  });

  it('lets errors before the stream propagate as HTTP errors, writing nothing', async () => {
    const service = { playground: jest.fn().mockRejectedValue(new NotFoundException()) };
    const res = fakeResponse();

    await expect(
      new ChatController(service as unknown as ChatService).playground(
        principal,
        body,
        res as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(res.status).toBe(0);
  });
});
