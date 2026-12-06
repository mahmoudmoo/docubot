import { ChatService } from './chat.service';

import type { ChatEngine } from './chat.engine';

describe('ChatService', () => {
  it('answers in the Playground with the workspace bot and retrieval details', async () => {
    const engine = { answer: jest.fn().mockResolvedValue({ conversationId: 'c1' }) };
    const service = new ChatService(engine as unknown as ChatEngine);
    const signal = new AbortController().signal;

    await service.playground('ws-1', { message: 'Hi' }, signal);
    await service.playground('ws-1', { message: 'And?', conversationId: 'c1' }, signal);

    expect(engine.answer).toHaveBeenNthCalledWith(1, {
      workspaceId: 'ws-1',
      question: 'Hi',
      source: 'PLAYGROUND',
      debug: true,
      signal,
    });
    expect(engine.answer).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ conversationId: 'c1' }),
    );
  });
});
