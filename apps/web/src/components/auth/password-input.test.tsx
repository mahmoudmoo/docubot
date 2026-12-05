import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { PasswordInput } from './password-input';

describe('PasswordInput', () => {
  it('hides the password until the toggle is pressed (en)', async () => {
    renderWithIntl(<PasswordInput aria-label="pw" defaultValue="secret" />, 'en');
    const input = screen.getByLabelText('pw');
    const toggle = screen.getByRole('button', { name: 'Show password' });

    expect(input).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await userEvent.setup().click(toggle);

    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('labels the toggle in Arabic', async () => {
    renderWithIntl(<PasswordInput aria-label="pw" />, 'ar');

    await userEvent.setup().click(screen.getByRole('button', { name: 'إظهار كلمة المرور' }));

    expect(screen.getByRole('button', { name: 'إخفاء كلمة المرور' })).toBeInTheDocument();
  });

  it('does not submit the surrounding form when toggled', async () => {
    let submitted = false;
    renderWithIntl(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submitted = true;
        }}
      >
        <PasswordInput aria-label="pw" />
      </form>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Show password' }));

    expect(submitted).toBe(false);
  });
});
