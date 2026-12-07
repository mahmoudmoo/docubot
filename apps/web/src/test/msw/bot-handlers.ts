import { http, HttpResponse } from 'msw';

import { type Bot, hasSufficientContrast } from '@docubot/shared';

import { apiUrl } from './auth-handlers';

export const defaultBot: Bot = {
  publicKey: 'bot_aaaaaaaaaaaaaaaa',
  name: 'Smile Assistant',
  welcomeMessage: 'أهلًا بيك!\nHi! Ask me about prices.',
  color: '#4F46E5',
  suggestedQuestions: ['What are your opening hours?'],
  allowedDomains: ['smilecare.example'],
  similarityThreshold: 0.6,
};

export interface FakeBotApi {
  handlers: ReturnType<typeof http.get>[];
  /** Current server-side bot. */
  state: Bot;
  /** Bodies received by `PATCH /bot`, in order. */
  patches: unknown[];
  /** When set, `PATCH /bot` answers 500 once. */
  failNextPatch: boolean;
  /** Number of `POST /bot/rotate-key` calls received. */
  rotations: number;
  /** When set, `POST /bot/rotate-key` answers 500 once. */
  failNextRotation: boolean;
}

/** In-memory stand-in for `GET/PATCH /bot` that mirrors the server's contrast rule. */
export function fakeBotApi(initial: Bot = defaultBot): FakeBotApi {
  const api: FakeBotApi = {
    handlers: [],
    state: { ...initial },
    patches: [],
    failNextPatch: false,
    rotations: 0,
    failNextRotation: false,
  };
  api.handlers = [
    http.get(apiUrl('/bot'), () => HttpResponse.json(api.state)),
    http.patch(apiUrl('/bot'), async ({ request }) => {
      const body = (await request.json()) as Partial<Bot>;
      api.patches.push(body);
      if (api.failNextPatch) {
        api.failNextPatch = false;
        return HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'boom', requestId: 'r1' } },
          { status: 500 },
        );
      }
      if (body.color !== undefined && !hasSufficientContrast(body.color)) {
        return HttpResponse.json(
          { error: { code: 'LOW_CONTRAST', message: 'low', requestId: 'r1' } },
          { status: 400 },
        );
      }
      api.state = { ...api.state, ...body };
      return HttpResponse.json(api.state);
    }),
    http.post(apiUrl('/bot/rotate-key'), () => {
      if (api.failNextRotation) {
        api.failNextRotation = false;
        return HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'boom', requestId: 'r1' } },
          { status: 500 },
        );
      }
      api.rotations += 1;
      api.state = {
        ...api.state,
        publicKey: `bot_rotated${String(api.rotations).padStart(5, '0')}`,
      };
      return HttpResponse.json({ publicKey: api.state.publicKey });
    }),
  ] as FakeBotApi['handlers'];
  return api;
}
