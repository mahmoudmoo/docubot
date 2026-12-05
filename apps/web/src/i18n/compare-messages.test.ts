import { describe, expect, it } from 'vitest';

import ar from '../../messages/ar.json';
import en from '../../messages/en.json';
import { compareMessages, flattenKeys } from './compare-messages';

describe('flattenKeys', () => {
  it('flattens nested namespaces into dotted paths', () => {
    expect(flattenKeys({ common: { save: 'Save', nested: { deep: 'x' } }, top: 'y' })).toEqual([
      'common.save',
      'common.nested.deep',
      'top',
    ]);
  });
});

describe('compareMessages', () => {
  it('reports keys missing in either direction (mismatched fixture)', () => {
    const reference = { common: { save: 'Save', cancel: 'Cancel' }, auth: { login: 'Log in' } };
    const other = { common: { save: 'حفظ', extra: 'زائد' }, auth: { login: 'دخول' } };

    expect(compareMessages(reference, other)).toEqual({
      missing: ['common.cancel'],
      extra: ['common.extra'],
    });
  });

  it('reports a whole namespace missing', () => {
    expect(compareMessages({ a: { b: 'x' } }, {})).toEqual({ missing: ['a.b'], extra: [] });
  });

  it('passes for identical key sets', () => {
    expect(compareMessages({ a: 'x' }, { a: 'y' })).toEqual({ missing: [], extra: [] });
  });

  it('keeps the real en.json and ar.json in sync', () => {
    expect(compareMessages(en, ar)).toEqual({ missing: [], extra: [] });
  });

  it('defines every required namespace', () => {
    expect(Object.keys(en)).toEqual(
      expect.arrayContaining([
        'common',
        'auth',
        'onboarding',
        'dashboard',
        'kb',
        'playground',
        'conversations',
        'widget',
        'settings',
        'landing',
      ]),
    );
  });
});
