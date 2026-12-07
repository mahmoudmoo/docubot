import {
  type Bot,
  BotSchema,
  type RotateKeyResponse,
  RotateKeyResponseSchema,
  type UpdateBotInput,
} from '@docubot/shared';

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

/** Issues a new public key; the previous one stops working at once. */
export async function rotateBotKey(api: ApiClient): Promise<RotateKeyResponse> {
  return RotateKeyResponseSchema.parse(await api.request('/bot/rotate-key', { method: 'POST' }));
}
