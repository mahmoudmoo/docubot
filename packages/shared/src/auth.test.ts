import { describe, expect, it } from 'vitest';

import {
  AuthSessionSchema,
  ChangePasswordFormSchema,
  ChangePasswordSchema,
  LoginSchema,
  SignupSchema,
} from './auth';

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('SignupSchema', () => {
  const valid = { name: 'Mona Adel', email: 'mona@clinic.example', password: 'longenough' };

  it('accepts a valid body and normalises the email', () => {
    expect(SignupSchema.parse({ ...valid, email: '  Mona@Clinic.EXAMPLE ' })).toEqual(valid);
  });

  it('trims the name', () => {
    expect(SignupSchema.parse({ ...valid, name: '  Mona Adel ' }).name).toBe('Mona Adel');
  });

  it('strips unknown keys (mass assignment)', () => {
    expect(SignupSchema.parse({ ...valid, role: 'admin' })).toEqual(valid);
  });

  it.each([
    [{ name: 'M' }, 'nameTooShort'],
    [{ name: 'x'.repeat(81) }, 'nameTooLong'],
    [{ email: 'not-an-email' }, 'emailInvalid'],
    [{ password: 'short' }, 'passwordTooShort'],
    [{ password: 'x'.repeat(129) }, 'passwordTooLong'],
  ])('rejects %o with the i18n key %s', (override, key) => {
    expect(firstMessage(SignupSchema.safeParse({ ...valid, ...override }))).toBe(key);
  });

  it('accepts the length boundaries (2/80 name, 8/128 password)', () => {
    expect(SignupSchema.safeParse({ ...valid, name: 'Al', password: 'x'.repeat(8) }).success).toBe(
      true,
    );
    expect(
      SignupSchema.safeParse({ ...valid, name: 'x'.repeat(80), password: 'x'.repeat(128) }).success,
    ).toBe(true);
  });
});

describe('LoginSchema', () => {
  it('accepts any non-empty password and normalises the email', () => {
    expect(LoginSchema.parse({ email: 'A@B.example', password: 'x' })).toEqual({
      email: 'a@b.example',
      password: 'x',
    });
  });

  it('requires a password', () => {
    expect(firstMessage(LoginSchema.safeParse({ email: 'a@b.example', password: '' }))).toBe(
      'passwordRequired',
    );
  });
});

describe('AuthSessionSchema', () => {
  it('accepts a session and never carries extra user fields', () => {
    const session = AuthSessionSchema.parse({
      user: { id: 'u1', email: 'a@b.example', name: 'A', passwordHash: 'x' },
      workspace: { id: 'w1', name: null, onboardingStep: 1, onboardingCompletedAt: null },
    });
    expect(session.user).toEqual({ id: 'u1', email: 'a@b.example', name: 'A' });
  });
});

describe('ChangePasswordSchema', () => {
  const valid = { currentPassword: 'old-password-1', newPassword: 'new-password-2' };

  it('accepts a valid body', () => {
    expect(ChangePasswordSchema.parse(valid)).toEqual(valid);
  });

  it('requires the current password and a policy-compliant new one (i18n keys)', () => {
    expect(firstMessage(ChangePasswordSchema.safeParse({ ...valid, currentPassword: '' }))).toBe(
      'currentPasswordRequired',
    );
    expect(firstMessage(ChangePasswordSchema.safeParse({ ...valid, newPassword: 'short' }))).toBe(
      'passwordTooShort',
    );
    expect(
      firstMessage(ChangePasswordSchema.safeParse({ ...valid, newPassword: 'x'.repeat(129) })),
    ).toBe('passwordTooLong');
  });
});

describe('ChangePasswordFormSchema', () => {
  const valid = {
    currentPassword: 'old-password-1',
    newPassword: 'new-password-2',
    confirmPassword: 'new-password-2',
  };

  it('accepts matching new passwords', () => {
    expect(ChangePasswordFormSchema.safeParse(valid).success).toBe(true);
  });

  it('flags a mismatching retype on the confirm field', () => {
    const result = ChangePasswordFormSchema.safeParse({ ...valid, confirmPassword: 'other-one-1' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['confirmPassword'],
      message: 'passwordsDoNotMatch',
    });
  });
});
