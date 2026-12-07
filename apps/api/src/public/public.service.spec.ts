import { ConflictException, NotFoundException } from '@nestjs/common';

import { WidgetConfigSchema } from '@docubot/shared';

import { PublicService } from './public.service';

import type { ChatEngine } from '../chat/chat.engine';
import type { ConversationsService } from '../conversations/conversations.service';
import type { PublicRepository, WidgetBot } from './public.repository';

const VISITOR = '0b6f0a7e-3f1c-4c8e-9a51-2c1d8f0e4b7a';
const KEY = 'bot_AAAAAAAAAAAAAAAA';

const bot: WidgetBot = {
  id: 'b1',
  workspaceId: 'w1',
  name: 'Smile Assistant',
  welcomeMessage: 'Hi!',
  color: '#4F46E5',
  suggestedQuestions: ['الكشف بكام؟'],
  allowedDomains: ['smilecare.example'],
  businessName: 'Smile Care',
  defaultLanguage: 'AR',
  widgetVisitorPerMinute: null,
  widgetDailyLimit: null,
};

function setup() {
  const repository = {
    findBotByPublicKey: jest.fn().mockResolvedValue(bot),
    visitorOwnsConversation: jest.fn().mockResolvedValue(true),
    visitorOwnsMessage: jest.fn().mockResolvedValue(true),
    findLeadTarget: jest
      .fn()
      .mockResolvedValue({ id: 'c1', status: 'UNANSWERED', fallbackMode: 'ASK_EMAIL' }),
    setLeadEmail: jest.fn().mockResolvedValue(undefined),
  };
  const stream = { conversationId: 'c1', language: 'en', events: [] };
  const engine = { answer: jest.fn().mockResolvedValue(stream) };
  const conversations = {
    setFeedback: jest.fn().mockResolvedValue({ id: 'm1', feedback: 'UP', content: 'secret' }),
  };
  const service = new PublicService(
    repository as unknown as PublicRepository,
    engine as unknown as ChatEngine,
    conversations as unknown as ConversationsService,
  );
  return { service, repository, engine, conversations, stream };
}

describe('PublicService', () => {
  describe('findBot', () => {
    it('resolves a well-formed key', async () => {
      const { service, repository } = setup();
      await expect(service.findBot(KEY)).resolves.toBe(bot);
      expect(repository.findBotByPublicKey).toHaveBeenCalledWith(KEY);
    });

    it('404s an unknown or rotated key', async () => {
      const { service, repository } = setup();
      repository.findBotByPublicKey.mockResolvedValue(null);
      await expect(service.findBot(KEY)).rejects.toThrow(NotFoundException);
    });

    it('404s a malformed key without a database query', async () => {
      const { service, repository } = setup();
      await expect(service.findBot("bot_' OR 1=1")).rejects.toThrow(NotFoundException);
      expect(repository.findBotByPublicKey).not.toHaveBeenCalled();
    });
  });

  describe('config', () => {
    it('exposes only the public fields (strict schema: no ids, domains, owner data)', () => {
      const { service } = setup();
      const config = service.config(bot);
      expect(WidgetConfigSchema.parse(config)).toEqual({
        name: 'Smile Assistant',
        businessName: 'Smile Care',
        welcomeMessage: 'Hi!',
        color: '#4F46E5',
        suggestedQuestions: ['الكشف بكام؟'],
        language: 'ar',
      });
      expect(JSON.stringify(config)).not.toMatch(/w1|b1|smilecare\.example/);
    });

    it('falls back to the bot name without a business name and maps the language', () => {
      const { service } = setup();
      expect(service.config({ ...bot, businessName: null, defaultLanguage: 'AUTO' })).toMatchObject(
        { businessName: 'Smile Assistant', language: 'auto' },
      );
      expect(service.config({ ...bot, defaultLanguage: 'EN' }).language).toBe('en');
    });
  });

  describe('chat', () => {
    const signal = new AbortController().signal;

    it('starts a new widget conversation in the bot tenant, without debug details', async () => {
      const { service, engine, repository, stream } = setup();
      await expect(service.chat(bot, { visitorId: VISITOR, message: 'Hi' }, signal)).resolves.toBe(
        stream,
      );
      expect(repository.visitorOwnsConversation).not.toHaveBeenCalled();
      expect(engine.answer).toHaveBeenCalledWith({
        workspaceId: 'w1',
        botId: 'b1',
        question: 'Hi',
        source: 'WIDGET',
        visitorId: VISITOR,
        debug: false,
        signal,
      });
    });

    it("continues the visitor's own conversation", async () => {
      const { service, engine, repository } = setup();
      await service.chat(bot, { visitorId: VISITOR, conversationId: 'c1', message: 'Hi' }, signal);
      expect(repository.visitorOwnsConversation).toHaveBeenCalledWith(bot, 'c1', VISITOR);
      expect(engine.answer).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'c1' }));
    });

    it("404s another visitor's conversation without calling the engine", async () => {
      const { service, engine, repository } = setup();
      repository.visitorOwnsConversation.mockResolvedValue(false);
      await expect(
        service.chat(bot, { visitorId: VISITOR, conversationId: 'c9', message: 'Hi' }, signal),
      ).rejects.toThrow(NotFoundException);
      expect(engine.answer).not.toHaveBeenCalled();
    });
  });

  describe('feedback', () => {
    it("rates the visitor's own answer and returns only the rating", async () => {
      const { service, conversations } = setup();
      await expect(
        service.feedback(bot, 'm1', { visitorId: VISITOR, feedback: 'UP' }),
      ).resolves.toEqual({ messageId: 'm1', feedback: 'UP' });
      expect(conversations.setFeedback).toHaveBeenCalledWith('w1', 'm1', 'UP');
    });

    it("404s a message outside the visitor's conversations", async () => {
      const { service, conversations, repository } = setup();
      repository.visitorOwnsMessage.mockResolvedValue(false);
      await expect(
        service.feedback(bot, 'm1', { visitorId: VISITOR, feedback: 'DOWN' }),
      ).rejects.toThrow(NotFoundException);
      expect(conversations.setFeedback).not.toHaveBeenCalled();
    });
  });

  describe('saveLead', () => {
    const body = { visitorId: VISITOR, email: 'visitor@example.com' };

    it("saves the email on the visitor's unanswered conversation without echoing it", async () => {
      const { service, repository } = setup();
      const result = await service.saveLead(bot, 'c1', body);
      expect(result).toEqual({ conversationId: 'c1', saved: true });
      expect(JSON.stringify(result)).not.toContain('visitor@example.com');
      expect(repository.findLeadTarget).toHaveBeenCalledWith(bot, 'c1', VISITOR);
      expect(repository.setLeadEmail).toHaveBeenCalledWith(bot, 'c1', 'visitor@example.com');
    });

    it("404s a conversation that is not the visitor's", async () => {
      const { service, repository } = setup();
      repository.findLeadTarget.mockResolvedValue(null);
      await expect(service.saveLead(bot, 'c9', body)).rejects.toThrow(NotFoundException);
      expect(repository.setLeadEmail).not.toHaveBeenCalled();
    });

    it('409s an answered conversation', async () => {
      const { service, repository } = setup();
      repository.findLeadTarget.mockResolvedValue({
        id: 'c1',
        status: 'ANSWERED',
        fallbackMode: 'ASK_EMAIL',
      });
      await expect(service.saveLead(bot, 'c1', body)).rejects.toThrow(ConflictException);
      expect(repository.setLeadEmail).not.toHaveBeenCalled();
    });

    it('409s when the workspace does not collect emails (SAY_ONLY)', async () => {
      const { service, repository } = setup();
      repository.findLeadTarget.mockResolvedValue({
        id: 'c1',
        status: 'UNANSWERED',
        fallbackMode: 'SAY_ONLY',
      });
      await expect(service.saveLead(bot, 'c1', body)).rejects.toThrow(ConflictException);
      expect(repository.setLeadEmail).not.toHaveBeenCalled();
    });
  });
});
