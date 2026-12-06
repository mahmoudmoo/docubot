import { describe, expect, it } from 'vitest';

import { defaultBot } from '@/test/msw/bot-handlers';

import {
  contrastError,
  isDirty,
  paintableColor,
  toValues,
  validateBot,
  withoutErrors,
} from './bot-values';

const FIELDS = [
  'name',
  'welcomeMessage',
  'color',
  'suggestedQuestions',
  'allowedDomains',
  'similarityThreshold',
] as const;
const saved = toValues(defaultBot);

describe('validateBot', () => {
  it('returns a normalised payload and drops blank suggested questions', () => {
    const result = validateBot(
      { ...saved, name: ' Bot ', color: '#0f766e', suggestedQuestions: ['Opening hours?', '  '] },
      FIELDS,
    );
    expect(result).toMatchObject({
      ok: true,
      payload: { name: 'Bot', color: '#0F766E', suggestedQuestions: ['Opening hours?'] },
    });
  });

  it('only validates and sends the requested fields', () => {
    const result = validateBot({ ...saved, allowedDomains: ['not a domain'] }, ['name']);
    expect(result).toEqual({ ok: true, payload: { name: 'Smile Assistant' } });
  });

  it('reports schema errors per field with message keys', () => {
    const result = validateBot(
      { ...saved, name: 'A', welcomeMessage: '', suggestedQuestions: ['ab'] },
      FIELDS,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        name: 'botNameTooShort',
        welcomeMessage: 'welcomeRequired',
        suggestedQuestions: 'questionTooShort',
      },
    });
  });

  it('flags a readable-hex but low-contrast colour, like the API does', () => {
    expect(validateBot({ ...saved, color: '#FFFF00' }, FIELDS)).toEqual({
      ok: false,
      errors: { color: 'colorLowContrast' },
    });
    expect(validateBot({ ...saved, color: '#12' }, FIELDS)).toEqual({
      ok: false,
      errors: { color: 'colorInvalid' },
    });
  });
});

describe('helpers', () => {
  it('contrastError only fires for complete, unreadable colours', () => {
    expect(contrastError('#FFFF00')).toBe('colorLowContrast');
    expect(contrastError('#4F46E5')).toBeUndefined();
    expect(contrastError('#FF')).toBeUndefined();
  });

  it('paintableColor falls back while the hex is incomplete', () => {
    expect(paintableColor('#0F766E')).toBe('#0F766E');
    expect(paintableColor('#0F7')).toBe('#4F46E5');
  });

  it('isDirty ignores whitespace, blank questions and hex case, but sees real edits', () => {
    expect(isDirty(saved, saved)).toBe(false);
    expect(
      isDirty(
        {
          ...saved,
          name: ' Smile Assistant ',
          color: '#4f46e5',
          suggestedQuestions: [...saved.suggestedQuestions, ' '],
        },
        saved,
      ),
    ).toBe(false);
    expect(isDirty({ ...saved, name: 'Other' }, saved)).toBe(true);
    expect(isDirty({ ...saved, similarityThreshold: 0.7 }, saved)).toBe(true);
    expect(isDirty({ ...saved, allowedDomains: [] }, saved)).toBe(true);
    expect(isDirty({ ...saved, suggestedQuestions: [] }, saved)).toBe(true);
  });

  it('withoutErrors clears only the edited fields', () => {
    expect(withoutErrors({ name: 'x', color: 'y' }, { name: 'z' })).toEqual({ color: 'y' });
  });
});
