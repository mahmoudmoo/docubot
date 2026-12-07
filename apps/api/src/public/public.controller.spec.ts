import { EventEmitter } from 'node:events';

import { NotFoundException } from '@nestjs/common';

import { type ChatEvent } from '@docubot/shared';

import { serializeSseEvent } from '../chat/sse';
import { PublicController } from './public.controller';

import type { WidgetChatDto, WidgetFeedbackDto, WidgetLeadDto } from './dto/widget.dto';
import type { WidgetBot } from './public.repository';
import type { PublicService } from './public.service';
import type { Response } from 'express';

const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';
const bot = { id: 'b1', workspaceId: 'w1' } as WidgetBot;
const chatBody: WidgetChatDto = Object.assign(Object.create(null) as WidgetChatDto, {
  visitorId: VISITOR,
  message: 'الكشف بكام؟',
});
const feedbackBody: WidgetFeedbackDto = Object.assign(Object.create(null) as WidgetFeedbackDto, {
  visitorId: VISITOR,
  feedback: 'UP' as const,
});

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

function setup() {
  const service = {
    config: jest.fn().mockReturnValue({ name: 'Smile Assistant' }),
    chat: jest.fn(),
    feedback: jest.fn().mockResolvedValue({ messageId: 'm1', feedback: 'UP' }),
    saveLead: jest.fn().mockResolvedValue({ conversationId: 'c1', saved: true }),
  };
  return { service, controller: new PublicController(service as unknown as PublicService) };
}

describe('PublicController', () => {
  it('preflight does nothing itself (the guard sets the CORS headers)', () => {
    const { controller } = setup();
    expect(() => {
      controller.preflight();
    }).not.toThrow();
  });

  it('returns the config of the resolved bot', () => {
    const { controller, service } = setup();
    expect(controller.config(bot)).toEqual({ name: 'Smile Assistant' });
    expect(service.config).toHaveBeenCalledWith(bot);
  });

  it('streams the answer of the resolved bot as SSE', async () => {
    const { controller, service } = setup();
    const events: ChatEvent[] = [
      { event: 'meta', data: { conversationId: 'c1', language: 'ar' } },
      { event: 'done', data: { messageId: 'm1', fallback: false, askEmail: false } },
    ];
    service.chat.mockResolvedValue({
      conversationId: 'c1',
      language: 'ar',
      events: (async function* () {
        await Promise.resolve();
        yield* events;
      })(),
    });
    const res = fakeResponse();
    const body = chatBody;

    await controller.chat(bot, body, res as unknown as Response);

    expect(service.chat).toHaveBeenCalledWith(bot, body, expect.any(AbortSignal));
    expect(res.status).toBe(200);
    expect(res.chunks).toEqual(events.map(serializeSseEvent));
  });

  it('lets 404s happen before the stream starts', async () => {
    const { controller, service } = setup();
    service.chat.mockRejectedValue(new NotFoundException());
    const res = fakeResponse();
    await expect(controller.chat(bot, chatBody, res as never)).rejects.toThrow(NotFoundException);
    expect(res.status).toBe(0);
  });

  it('rates a message', async () => {
    const { controller, service } = setup();
    const body = feedbackBody;
    await expect(controller.feedback(bot, 'm1', body)).resolves.toEqual({
      messageId: 'm1',
      feedback: 'UP',
    });
    expect(service.feedback).toHaveBeenCalledWith(bot, 'm1', body);
  });

  it('saves a lead', async () => {
    const { controller, service } = setup();
    const body: WidgetLeadDto = Object.assign(Object.create(null) as WidgetLeadDto, {
      visitorId: VISITOR,
      email: 'visitor@example.com',
    });
    await expect(controller.lead(bot, 'c1', body)).resolves.toEqual({
      conversationId: 'c1',
      saved: true,
    });
    expect(service.saveLead).toHaveBeenCalledWith(bot, 'c1', body);
  });
});
