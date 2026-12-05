import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, apiUrl, newSession } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import { SignupForm } from './signup-form';

const replace = vi.fn();
const router = { replace };
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }));

async function fill(
  values: { name?: string; email?: string; password?: string },
  locale: 'en' | 'ar' = 'en',
) {
  const labels =
    locale === 'en'
      ? { name: 'Full name', email: 'Work email', password: 'Password' }
      : { name: 'الاسم بالكامل', email: 'البريد الإلكتروني للعمل', password: 'كلمة المرور' };
  const user = userEvent.setup();
  if (values.name !== undefined) await user.type(screen.getByLabelText(labels.name), values.name);
  if (values.email !== undefined)
    await user.type(screen.getByLabelText(labels.email), values.email);
  if (values.password !== undefined) {
    await user.type(screen.getByLabelText(labels.password), values.password);
  }
  return user;
}

describe('SignupForm', () => {
  beforeEach(() => {
    replace.mockClear();
  });

  it('shows the password hint and inline validation errors in English', async () => {
    renderWithIntl(<SignupForm />, 'en');
    expect(screen.getByText('At least 8 characters.')).toBeInTheDocument();

    const user = await fill({ name: 'M', email: 'nope', password: 'short' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter at least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Full name')).toHaveAttribute('aria-invalid', 'true');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows validation errors in Arabic', async () => {
    renderWithIntl(<SignupForm />, 'ar');

    const user = await fill({ name: 'M', email: 'nope', password: 'short' }, 'ar');
    await user.click(screen.getByRole('button', { name: 'إنشاء الحساب' }));

    expect(await screen.findByText('اكتب حرفين على الأقل.')).toBeInTheDocument();
    expect(screen.getByText('اكتب بريدًا إلكترونيًا صحيحًا.')).toBeInTheDocument();
    expect(screen.getByText('استخدم 8 أحرف على الأقل.')).toBeInTheDocument();
  });

  it('submits the normalised body and goes to onboarding', async () => {
    let body: unknown;
    server.use(
      http.post(apiUrl('/auth/signup'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(newSession, { status: 201 });
      }),
    );
    renderWithIntl(<SignupForm />, 'en');

    const user = await fill({
      name: 'Mona Adel',
      email: ' Mona@Clinic.example',
      password: 'longenough',
    });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/onboarding');
    });
    expect(body).toEqual({
      name: 'Mona Adel',
      email: 'mona@clinic.example',
      password: 'longenough',
    });
  });

  it.each([
    [409, 'CONFLICT', 'An account with this email may already exist. Try logging in instead.'],
    [429, 'RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.'],
    [500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.'],
  ])('shows an alert for HTTP %i', async (status, code, message) => {
    server.use(http.post(apiUrl('/auth/signup'), () => apiError(status, code)));
    renderWithIntl(<SignupForm />, 'en');

    const user = await fill({
      name: 'Mona Adel',
      email: 'mona@clinic.example',
      password: 'longenough',
    });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the duplicate-email alert in Arabic', async () => {
    server.use(http.post(apiUrl('/auth/signup'), () => apiError(409, 'CONFLICT')));
    renderWithIntl(<SignupForm />, 'ar');

    const user = await fill(
      { name: 'منى', email: 'mona@clinic.example', password: 'longenough' },
      'ar',
    );
    await user.click(screen.getByRole('button', { name: 'إنشاء الحساب' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('قد يكون هناك حساب بهذا البريد');
  });

  it('disables the button while submitting', async () => {
    let release: () => void = () => undefined;
    server.use(
      http.post(apiUrl('/auth/signup'), async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    renderWithIntl(<SignupForm />, 'en');

    const user = await fill({
      name: 'Mona Adel',
      email: 'mona@clinic.example',
      password: 'longenough',
    });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();
    });
    release();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
