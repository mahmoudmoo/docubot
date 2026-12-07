import { ConversationsController } from './conversations.controller';

const principal = { workspaceId: 'ws-1' } as never;

function setup() {
  const service = { list: jest.fn(), counts: jest.fn(), get: jest.fn(), setFeedback: jest.fn() };
  return { service, controller: new ConversationsController(service as never) };
}

describe('ConversationsController', () => {
  it('scopes every call to the workspace of the authenticated user', async () => {
    const { service, controller } = setup();
    service.list.mockResolvedValue({ items: [], nextCursor: null });
    service.get.mockResolvedValue({ id: 'c1' });
    service.setFeedback.mockResolvedValue({ id: 'm1' });
    const query = { filter: 'all', limit: 20 } as never;

    await controller.list(principal, query);
    await controller.counts(principal);
    await controller.get(principal, 'c1');
    await controller.feedback(principal, 'm1', { feedback: 'UP' } as never);

    expect(service.list).toHaveBeenCalledWith('ws-1', query);
    expect(service.counts).toHaveBeenCalledWith('ws-1');
    expect(service.get).toHaveBeenCalledWith('ws-1', 'c1');
    expect(service.setFeedback).toHaveBeenCalledWith('ws-1', 'm1', 'UP');
  });
});
