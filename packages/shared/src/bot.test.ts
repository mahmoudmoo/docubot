import { describe, expect, it } from 'vitest';

import {
  BOT_COLOR_PALETTE,
  contrastWithWhite,
  hasSufficientContrast,
  normalizeAllowedDomain,
  UpdateBotSchema,
} from './bot';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('contrast', () => {
  it('every palette colour is readable with white text', () => {
    for (const color of BOT_COLOR_PALETTE) {
      expect(hasSufficientContrast(color)).toBe(true);
    }
  });

  it('white on white is 1:1 and black on white is 21:1', () => {
    expect(contrastWithWhite('#FFFFFF')).toBeCloseTo(1, 1);
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0);
  });

  it.each(['#FFFF00', '#AAAAAA', '#FFFFFF'])('%s is too light', (color) => {
    expect(hasSufficientContrast(color)).toBe(false);
  });
});

describe('normalizeAllowedDomain', () => {
  it.each([
    ['Clinic.Example', 'clinic.example'],
    ['https://www.clinic.example/path?x=1', 'www.clinic.example'],
    ['*.clinic.example', '*.clinic.example'],
    ['clinic.example:8443', 'clinic.example'],
    ['localhost', 'localhost'],
    ['http://localhost:3000', 'localhost'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeAllowedDomain(input)).toBe(expected);
  });

  it.each(['', 'not a domain', '*.', '*example.com', '1.2.3.4', 'a..b.example', '**.x.example'])(
    'rejects %j',
    (input) => {
      expect(normalizeAllowedDomain(input)).toBeNull();
    },
  );
});

describe('UpdateBotSchema', () => {
  it('accepts an empty patch and drops unknown keys', () => {
    expect(UpdateBotSchema.parse({ publicKey: 'x', id: 'y' })).toEqual({});
  });

  it('trims and normalises', () => {
    const parsed = UpdateBotSchema.parse({
      name: '  Smile Bot ',
      welcomeMessage: ' Hi\nthere ',
      color: '#0f766e',
      suggestedQuestions: [' Opening hours? '],
      allowedDomains: ['https://A.example/x', 'a.example', '*.b.example'],
      similarityThreshold: 0.7,
    });
    expect(parsed).toEqual({
      name: 'Smile Bot',
      welcomeMessage: 'Hi\nthere',
      color: '#0F766E',
      suggestedQuestions: ['Opening hours?'],
      allowedDomains: ['a.example', '*.b.example'],
      similarityThreshold: 0.7,
    });
  });

  it.each([
    [{ name: 'A' }, 'botNameTooShort'],
    [{ name: 'x'.repeat(41) }, 'botNameTooLong'],
    [{ welcomeMessage: '   ' }, 'welcomeRequired'],
    [{ welcomeMessage: 'x'.repeat(501) }, 'welcomeTooLong'],
    [{ color: 'red' }, 'colorInvalid'],
    [{ color: '#FFF' }, 'colorInvalid'],
    [{ suggestedQuestions: ['ab'] }, 'questionTooShort'],
    [{ suggestedQuestions: ['x'.repeat(81)] }, 'questionTooLong'],
    [{ suggestedQuestions: ['abc', 'abc', 'abc', 'abc', 'abc'] }, 'tooManyQuestions'],
    [{ allowedDomains: ['nope nope'] }, 'domainInvalid'],
    [{ allowedDomains: Array.from({ length: 11 }, (_, i) => `a${i}.example`) }, 'tooManyDomains'],
    [{ similarityThreshold: 0.49 }, 'thresholdRange'],
    [{ similarityThreshold: 0.91 }, 'thresholdRange'],
  ])('rejects %j with %s', (body, message) => {
    expect(firstMessage(UpdateBotSchema.safeParse(body))).toBe(message);
  });

  it('accepts the threshold bounds', () => {
    expect(UpdateBotSchema.safeParse({ similarityThreshold: 0.5 }).success).toBe(true);
    expect(UpdateBotSchema.safeParse({ similarityThreshold: 0.9 }).success).toBe(true);
  });
});
