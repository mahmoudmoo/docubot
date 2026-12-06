import { useState } from 'react';

import {
  type Bot,
  BOT_COLOR_PALETTE,
  contrastWithWhite,
  hasSufficientContrast,
  type UpdateBotInput,
  UpdateBotSchema,
} from '@docubot/shared';

/** What the settings form edits. Free text while typing; validated on save. */
export interface BotValues {
  name: string;
  welcomeMessage: string;
  color: string;
  suggestedQuestions: string[];
  allowedDomains: string[];
  similarityThreshold: number;
}

export type BotField = keyof BotValues;
/** Field -> `widget.validation.*` message key. */
export type BotErrors = Partial<Record<BotField, string>>;

export const FALLBACK_COLOR = BOT_COLOR_PALETTE[0];
const HEX = /^#[0-9a-f]{6}$/i;

export const toValues = (bot: Bot): BotValues => ({
  name: bot.name,
  welcomeMessage: bot.welcomeMessage,
  color: bot.color,
  suggestedQuestions: [...bot.suggestedQuestions],
  allowedDomains: [...bot.allowedDomains],
  similarityThreshold: bot.similarityThreshold,
});

/** A colour safe to paint with: the typed one when it is a full hex, else the default. */
export const paintableColor = (color: string): string => (HEX.test(color) ? color : FALLBACK_COLOR);

/** Blank suggested questions are dropped rather than rejected: an empty row is just unused. */
const cleaned = (values: BotValues): BotValues => ({
  ...values,
  suggestedQuestions: values.suggestedQuestions.filter((question) => question.trim() !== ''),
});

export function isDirty(current: BotValues, saved: BotValues): boolean {
  const a = cleaned(current);
  const b = cleaned(saved);
  return (
    a.name.trim() !== b.name.trim() ||
    a.welcomeMessage.trim() !== b.welcomeMessage.trim() ||
    a.color.toUpperCase() !== b.color.toUpperCase() ||
    a.similarityThreshold !== b.similarityThreshold ||
    JSON.stringify(a.suggestedQuestions.map((q) => q.trim())) !==
      JSON.stringify(b.suggestedQuestions.map((q) => q.trim())) ||
    JSON.stringify(a.allowedDomains) !== JSON.stringify(b.allowedDomains)
  );
}

/** The contrast warning for a full, but unreadable, colour. */
export function contrastError(color: string): string | undefined {
  return HEX.test(color) && !hasSufficientContrast(color) ? 'colorLowContrast' : undefined;
}

export const contrastRatio = (color: string): string => contrastWithWhite(color).toFixed(1);

export type Validation = { ok: true; payload: UpdateBotInput } | { ok: false; errors: BotErrors };

/**
 * Validates with the same Zod schema the API uses, plus the contrast rule the API enforces as
 * `LOW_CONTRAST`, so the browser and the server can never disagree about what is acceptable.
 */
export function validateBot(values: BotValues, fields: readonly BotField[]): Validation {
  const candidate = cleaned(values);
  const picked = Object.fromEntries(
    Object.entries(candidate).filter(([field]) => (fields as readonly string[]).includes(field)),
  );
  const result = UpdateBotSchema.safeParse(picked);
  const found: [string, string][] = result.success
    ? []
    : result.error.issues.map((issue) => [String(issue.path[0]), issue.message]);
  if (fields.includes('color') && !found.some(([field]) => field === 'color')) {
    const lowContrast = contrastError(candidate.color);
    if (lowContrast) found.push(['color', lowContrast]);
  }
  if (result.success && found.length === 0) return { ok: true, payload: result.data };
  // The first message per field wins.
  const errors: BotErrors = Object.fromEntries([...found].reverse());
  return { ok: false, errors };
}

/** Drops the errors of the fields just edited: typing in a field clears its message. */
export function withoutErrors(errors: BotErrors, patch: Partial<BotValues>): BotErrors {
  return Object.fromEntries(Object.entries(errors).filter(([field]) => !(field in patch)));
}

/** Draft state for a settings form, with dirty detection against the last saved bot. */
export function useBotDraft(saved: Bot) {
  const [values, setValues] = useState<BotValues>(() => toValues(saved));
  const [baseline, setBaseline] = useState<BotValues>(() => toValues(saved));
  return {
    values,
    setValues,
    dirty: isDirty(values, baseline),
    /** Marks `bot` as the new saved state (after a successful save). */
    markSaved: (bot: Bot) => {
      const next = toValues(bot);
      setBaseline(next);
      setValues(next);
    },
  };
}
