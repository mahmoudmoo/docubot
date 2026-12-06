import { type Bot, BotSchema, type UpdateBotInput } from '@docubot/shared';

import type { ApiClient } from './client';

/** Validates the response so contract drift fails here, not deep in the UI. */
async function bot(promise: Promise<unknown>): Promise<Bot> {
  return BotSchema.parse(await promise);
}

export function fetchBot(api: ApiClient): Promise<Bot> {
  return bot(api.request('/bot'));
}

export function updateBot(api: ApiClient, input: UpdateBotInput): Promise<Bot> {
  return bot(api.request('/bot', { method: 'PATCH', body: JSON.stringify(input) }));
}
