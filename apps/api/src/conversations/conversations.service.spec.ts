import { BadRequestException, NotFoundException } from '@nestjs/common';

import { type ConversationRecord, type MessageRecord } from './conversations.repository';
import { ConversationsService } from './conversations.service';
import { decodeCursor, encodeCursor } from './cursor';

const record = (n: number, overrides: Partial<ConversationRecord> = {}): ConversationRecord => ({
  id: `c${n}`,
  number: 1000 + n,
  language: n % 2 === 0 ? 'AR' : 'EN',
  status: 'ANSWERED',
  hasNegativeFeedback: false,
  source: 'PLAYGROUND',
  leadEmail: null,
  lastMessageAt: new Date(Date.UTC(2026, 11, 1, 0, 0, 100 - n)),
  firstQuestion: `question ${n}`,
  ...overrides,
});

const message = (overrides: Partial<MessageRecord> = {}): MessageRecord => ({
  id: 'm1',
  conversationId: 'c1',
  role: 'ASSISTANT',
  content: 'answer',
  language: 'EN',
  fallback: false,
  sources: [{ documentId: 'd1', documentName: 'faq.txt', score: 0.9 }],
  feedback: 'NONE',
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides,
});

function setup() {
  const conversations = { list: jest.fn(), counts: jest.fn(), findWithMessages: jest.fn() };
  const messages = { findRef: jest.fn(), setFeedback: jest.fn() };
  const service = new ConversationsService(conversations as never, messages as never);
  return { conversations, messages, service };
}

describe('ConversationsService.list', () => {
  it('maps rows to summaries with display number and lowercase language', async () => {
    const { conversations, service } = setup();
    conversations.list.mockResolvedValue([record(2, { leadEmail: 'a@b.co' })]);

    const result = await service.list('ws-1', { filter: 'all', limit: 20 });

    expect(result.nextCursor).toBeNull();
    expect(result.items).toEqual([
      {
        id: 'c2',
        number: 1002,
        displayNumber: '#1002',
        firstQuestion: 'question 2',
        language: 'ar',
        status: 'ANSWERED',
        hasNegativeFeedback: false,
        source: 'PLAYGROUND',
        leadEmail: 'a@b.co',
        lastMessageAt: '2026-12-01T00:01:38.000Z',
      },
    ]);
  });

  it('asks for one extra row and returns a cursor pointing at the last item of the page', async () => {
    const { conversations, service } = setup();
    conversations.list.mockResolvedValue([record(1), record(2), record(3)]);

    const result = await service.list('ws-1', { filter: 'negative', limit: 2 });

    expect(conversations.list).toHaveBeenCalledWith('ws-1', {
      filter: 'negative',
      cursor: undefined,
      limit: 3,
    });
    expect(result.items.map((item) => item.id)).toEqual(['c1', 'c2']);
    expect(decodeCursor(result.nextCursor ?? '')).toEqual({
      lastMessageAt: record(2).lastMessageAt,
      id: 'c2',
    });
  });

  it('decodes the incoming cursor, keeps a null language and rejects a bad cursor', async () => {
    const { conversations, service } = setup();
    conversations.list.mockResolvedValue([record(1, { language: null })]);
    const cursor = encodeCursor({ lastMessageAt: new Date('2026-12-01T00:00:00.000Z'), id: 'x' });

    const result = await service.list('ws-1', { filter: 'unanswered', limit: 5, cursor });

    expect(result.items[0]?.language).toBeNull();
    expect(conversations.list).toHaveBeenCalledWith('ws-1', {
      filter: 'unanswered',
      cursor: { lastMessageAt: new Date('2026-12-01T00:00:00.000Z'), id: 'x' },
      limit: 6,
    });
    await expect(service.list('ws-1', { filter: 'all', limit: 5, cursor: '%%' })).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('ConversationsService.get', () => {
  it('returns the summary with messages and parsed sources', async () => {
    const { conversations, service } = setup();
    conversations.findWithMessages.mockResolvedValue({
      ...record(1, { leadEmail: 'lead@example.com' }),
      messages: [message({ role: 'USER', sources: 'garbage' }), message()],
    });

    const detail = await service.get('ws-1', 'c1');

    expect(detail.leadEmail).toBe('lead@example.com');
    expect(detail.messages.map((m) => m.role)).toEqual(['USER', 'ASSISTANT']);
    expect(detail.messages[0]?.sources).toEqual([]);
    expect(detail.messages[1]?.sources).toHaveLength(1);
  });

  it('is a 404 for a conversation of another workspace', async () => {
    const { conversations, service } = setup();
    conversations.findWithMessages.mockResolvedValue(null);

    await expect(service.get('ws-1', 'c1')).rejects.toThrow(NotFoundException);
  });
});

describe('ConversationsService.setFeedback', () => {
  it('rates an assistant answer through the repository', async () => {
    const { messages, service } = setup();
    const ref = { id: 'm1', role: 'ASSISTANT', conversationId: 'c1' };
    messages.findRef.mockResolvedValue(ref);
    messages.setFeedback.mockResolvedValue(message({ feedback: 'DOWN' }));

    const result = await service.setFeedback('ws-1', 'm1', 'DOWN');

    expect(messages.setFeedback).toHaveBeenCalledWith('ws-1', ref, 'DOWN');
    expect(result.feedback).toBe('DOWN');
  });

  it('is a 404 when the message is not in the workspace', async () => {
    const { messages, service } = setup();
    messages.findRef.mockResolvedValue(null);

    await expect(service.setFeedback('ws-1', 'm1', 'UP')).rejects.toThrow(NotFoundException);
  });

  it('is a 400 for a visitor question and writes nothing', async () => {
    const { messages, service } = setup();
    messages.findRef.mockResolvedValue({ id: 'm1', role: 'USER', conversationId: 'c1' });

    await expect(service.setFeedback('ws-1', 'm1', 'UP')).rejects.toThrow(BadRequestException);
    expect(messages.setFeedback).not.toHaveBeenCalled();
  });
});

describe('ConversationsService.counts', () => {
  it('returns the repository counts of the workspace', async () => {
    const { conversations, service } = setup();
    conversations.counts.mockResolvedValue({ all: 5, unanswered: 2, negative: 1 });

    await expect(service.counts('ws-1')).resolves.toEqual({ all: 5, unanswered: 2, negative: 1 });
    expect(conversations.counts).toHaveBeenCalledWith('ws-1');
  });
});
