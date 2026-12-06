import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WidgetStorage } from './storage';

const KEY = 'bot_AAAAAAAAAAAAAAAA';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('WidgetStorage', () => {
  it('creates a random UUID visitor id once and keeps it in localStorage', () => {
    const storage = new WidgetStorage(KEY);
    const id = storage.visitorId();
    expect(id).toMatch(UUID);
    expect(localStorage.getItem(`docubot:${KEY}:visitor`)).toBe(id);
    expect(new WidgetStorage(KEY).visitorId()).toBe(id);
  });

  it('replaces a tampered visitor id', () => {
    localStorage.setItem(`docubot:${KEY}:visitor`, 'not-a-uuid');
    expect(new WidgetStorage(KEY).visitorId()).toMatch(UUID);
  });

  it('keeps the conversation and transcript per tab, per bot', () => {
    const storage = new WidgetStorage(KEY);
    storage.setConversationId('c1');
    storage.setTranscript([{ role: 'user', text: 'Hi' }]);
    expect(storage.conversationId()).toBe('c1');
    expect(storage.transcript()).toEqual([{ role: 'user', text: 'Hi' }]);
    expect(new WidgetStorage('bot_BBBBBBBBBBBBBBBB').conversationId()).toBeUndefined();

    storage.setConversationId(undefined);
    expect(storage.conversationId()).toBeUndefined();
  });

  it('drops a corrupt transcript and invalid entries', () => {
    const storage = new WidgetStorage(KEY);
    sessionStorage.setItem(`docubot:${KEY}:transcript`, '{broken');
    expect(storage.transcript()).toEqual([]);
    sessionStorage.setItem(`docubot:${KEY}:transcript`, '{"role":"user"}');
    expect(storage.transcript()).toEqual([]);
    sessionStorage.setItem(
      `docubot:${KEY}:transcript`,
      JSON.stringify([{ role: 'system', text: 'x' }, null, { role: 'assistant', text: 'ok' }]),
    );
    expect(storage.transcript()).toEqual([{ role: 'assistant', text: 'ok' }]);
  });

  it('keeps working when storage throws (privacy mode, full quota)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const storage = new WidgetStorage(KEY);
    expect(storage.visitorId()).toMatch(UUID);
    expect(() => {
      storage.setConversationId('c1');
    }).not.toThrow();
    expect(storage.conversationId()).toBeUndefined();
    expect(storage.transcript()).toEqual([]);
  });

  it('keeps working when the storage objects themselves are blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const storage = new WidgetStorage(KEY);
    expect(storage.visitorId()).toMatch(UUID);
    expect(storage.conversationId()).toBeUndefined();
  });
});
