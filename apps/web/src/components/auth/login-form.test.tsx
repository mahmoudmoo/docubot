import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, authHandlers, newSession } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { LoginForm } from './login-form';

const replace = vi.fn();
const router = { replace };
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }));

async function submit(email: string, password: string, locale: 'en' | 'ar' = 'en') {
  const user = userEvent.setup();
  const labels =
    locale === 'en'
      ? { email: 'Email', password: 'Password', submit: 'Log in' }
      : { email: 'البريد الإلكتروني', password: 'كلمة المرور', submit: 'تسجيل الدخول' };
  if (email) await user.type(screen.getByLabelText(labels.email), email);
  if (password) await user.type(screen.getByLabelText(labels.password), password);
  await user.click(screen.getByRole('button', { name: labels.submit }));
}

describe('LoginForm', () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it('validates email and password in English', async () => {
    renderWithIntl(<LoginForm />, 'en');

    await submit('nope', '');

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
  });

  it('validates in Arabic', async () => {
    renderWithIntl(<LoginForm />, 'ar');

    await submit('', '', 'ar');

    expect(await screen.findByText('اكتب بريدًا إلكترونيًا صحيحًا.')).toBeInTheDocument();
    expect(screen.getByText('اكتب كلمة المرور.')).toBeInTheDocument();
  });

  it('goes to the dashboard when onboarding is complete', async () => {
    server.use(authHandlers.loginOk());
    renderWithIntl(<LoginForm />, 'en');

    await submit('owner@clinic.example', 'whatever');

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('goes to onboarding when it is not finished', async () => {
    server.use(authHandlers.loginOk(newSession));
    renderWithIntl(<LoginForm />, 'en');

    await submit('owner@clinic.example', 'whatever');

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/onboarding');
    });
  });

  it.each([
    ['en' as const, 'The email or password is incorrect.'],
    ['ar' as const, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'],
  ])('shows invalid credentials (%s)', async (locale, message) => {
    server.use(http.post(apiUrl('/auth/login'), () => apiError(401, 'INVALID_CREDENTIALS')));
    renderWithIntl(<LoginForm />, locale);

    await submit('owner@clinic.example', 'wrong', locale);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows a generic error when the network fails', async () => {
    server.use(http.post(apiUrl('/auth/login'), () => Response.error()));
    renderWithIntl(<LoginForm />, 'en');

    await submit('owner@clinic.example', 'x');

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});
