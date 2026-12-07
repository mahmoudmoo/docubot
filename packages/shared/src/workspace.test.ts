import { describe, expect, it } from 'vitest';

import {
  BusinessDetailsSchema,
  DeleteWorkspaceSchema,
  normalizeWebsite,
  OnboardingProgressSchema,
  UpdateWorkspaceSchema,
  WorkspaceSchema,
} from './workspace';

const firstMessage = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('normalizeWebsite', () => {
  it.each([
    ['smilecare.example', 'smilecare.example'],
    ['https://SmileCare.example/en/about?x=1#top', 'smilecare.example'],
    ['http://www.smilecare.example:8080/', 'www.smilecare.example'],
    ['  smilecare.example/path  ', 'smilecare.example'],
    ['user:pw@smilecare.example', 'smilecare.example'],
    ['smilecare.example.', 'smilecare.example'],
    ['https://عيادة.example', null],
    ['clinic.co.uk', 'clinic.co.uk'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeWebsite(input)).toBe(expected);
  });

  it.each(['localhost', '127.0.0.1', 'not a domain', '-bad-.example', 'a..example', 'x.e', ''])(
    'rejects %j',
    (input) => {
      expect(normalizeWebsite(input)).toBeNull();
    },
  );

  it('rejects hostnames longer than 253 characters', () => {
    expect(normalizeWebsite(`${'a'.repeat(60)}.`.repeat(5) + 'example')).toBeNull();
  });
});

describe('UpdateWorkspaceSchema', () => {
  it('accepts a partial body and normalises name and website', () => {
    expect(
      UpdateWorkspaceSchema.parse({
        name: '  Smile Care ',
        website: 'https://smilecare.example/x',
      }),
    ).toEqual({ name: 'Smile Care', website: 'smilecare.example' });
  });

  it('turns a blank website into null (clears it)', () => {
    expect(UpdateWorkspaceSchema.parse({ website: '   ' })).toEqual({ website: null });
  });

  it('strips unknown keys (mass assignment)', () => {
    const parsed = UpdateWorkspaceSchema.parse({
      name: 'Smile Care',
      ownerId: 'u2',
      workspaceId: 'w2',
      onboardingStep: 4,
      onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(parsed).toEqual({ name: 'Smile Care' });
  });

  it.each([
    [{ name: 'A' }, 'workspaceNameTooShort'],
    [{ name: ' A ' }, 'workspaceNameTooShort'],
    [{ name: 'x'.repeat(101) }, 'workspaceNameTooLong'],
    [{ website: 'not a domain' }, 'websiteInvalid'],
  ])('rejects %o with the i18n key %s', (body, key) => {
    expect(firstMessage(UpdateWorkspaceSchema.safeParse(body))).toBe(key);
  });

  it('rejects unknown enum values', () => {
    expect(UpdateWorkspaceSchema.safeParse({ defaultLanguage: 'FR' }).success).toBe(false);
    expect(UpdateWorkspaceSchema.safeParse({ fallbackMode: 'NOPE' }).success).toBe(false);
  });
});

describe('BusinessDetailsSchema', () => {
  it('requires every step-1 field', () => {
    expect(BusinessDetailsSchema.safeParse({}).success).toBe(false);
    expect(
      BusinessDetailsSchema.parse({ name: 'Smile Care', website: '', defaultLanguage: 'AUTO' }),
    ).toEqual({ name: 'Smile Care', website: null, defaultLanguage: 'AUTO' });
  });
});

describe('OnboardingProgressSchema', () => {
  it('accepts a step or completion and strips extras', () => {
    expect(OnboardingProgressSchema.parse({ step: 2, ownerId: 'x' })).toEqual({ step: 2 });
    expect(OnboardingProgressSchema.parse({ completed: true })).toEqual({ completed: true });
  });

  it.each([
    {},
    { step: 0 },
    { step: 5 },
    { step: 1.5 },
    { completed: false },
    { step: '2' },
    { step: 2, completed: true },
  ])('rejects %o', (body) => {
    expect(OnboardingProgressSchema.safeParse(body).success).toBe(false);
  });
});

describe('WorkspaceSchema', () => {
  it('describes the public workspace without the owner', () => {
    const workspace = {
      id: 'w1',
      name: null,
      website: null,
      defaultLanguage: 'AUTO',
      fallbackMode: 'ASK_EMAIL',
      onboardingStep: 1,
      onboardingCompletedAt: null,
    };
    expect(WorkspaceSchema.parse({ ...workspace, ownerId: 'u1' })).toEqual(workspace);
  });
});

describe('DeleteWorkspaceSchema', () => {
  it('keeps the typed name exactly as given (no trimming: the match is exact)', () => {
    expect(DeleteWorkspaceSchema.parse({ confirmName: ' Smile Care ' })).toEqual({
      confirmName: ' Smile Care ',
    });
  });

  it('requires a non-empty confirmation', () => {
    const result = DeleteWorkspaceSchema.safeParse({ confirmName: '' });
    expect(result.error?.issues[0]?.message).toBe('confirmNameRequired');
  });
});
