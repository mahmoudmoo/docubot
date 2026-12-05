import { describe, expect, it } from 'vitest';

import { cn } from './utils';

describe('cn', () => {
  it('joins conditional classes', () => {
    const isHidden = Math.random() > 2;

    expect(cn('p-2', isHidden && 'hidden', 'text-sm')).toBe('p-2 text-sm');
  });

  it('lets later Tailwind classes win over conflicting earlier ones', () => {
    expect(cn('ps-2 text-sm', 'ps-4')).toBe('text-sm ps-4');
  });
});
