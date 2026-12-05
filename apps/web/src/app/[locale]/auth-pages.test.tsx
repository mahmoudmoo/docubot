import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import DashboardPage from './dashboard/page';
import LoginPage, { generateMetadata as loginMetadata } from './login/page';
import OnboardingPage, { generateMetadata as onboardingMetadata } from './onboarding/page';
import SignupPage, { generateMetadata as signupMetadata } from './signup/page';

vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button type="button">switch</button>,
}));
vi.mock('@/components/auth/signup-form', () => ({
  SignupForm: () => <form aria-label="signup" />,
}));
vi.mock('@/components/auth/login-form', () => ({ LoginForm: () => <form aria-label="login" /> }));
vi.mock('@/components/auth/session-placeholder', () => ({
  SessionPlaceholder: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/onboarding/onboarding-wizard', () => ({
  OnboardingWizard: () => <h1>wizard</h1>,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: ({ locale }: { locale: string }) =>
    Promise.resolve((key: string) => `${locale}:${key}`),
}));

const params = (locale: string) => ({ params: Promise.resolve({ locale }) });

describe('auth pages', () => {
  it('renders the sign-up card in English with a link to log in', () => {
    renderWithIntl(<SignupPage />, 'en');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Start with a free workspace. No card needed.')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'signup' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('renders the sign-up card in Arabic', () => {
    renderWithIntl(<SignupPage />, 'ar');

    expect(screen.getByRole('heading', { level: 1, name: 'أنشئ حسابك' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'تسجيل الدخول' })).toBeInTheDocument();
  });

  it('renders the log-in card with a link to create an account (en + ar)', () => {
    const { unmount } = renderWithIntl(<LoginPage />, 'en');
    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/signup',
    );
    unmount();

    renderWithIntl(<LoginPage />, 'ar');
    expect(screen.getByRole('link', { name: 'أنشئ حسابًا' })).toBeInTheDocument();
  });

  it('builds localized page titles', async () => {
    await expect(signupMetadata(params('ar'))).resolves.toEqual({
      title: 'ar:signupTitle · DocuBot',
    });
    await expect(loginMetadata(params('en'))).resolves.toEqual({
      title: 'en:loginTitle · DocuBot',
    });
  });

  it('renders the onboarding wizard and the dashboard placeholder', () => {
    const { unmount } = renderWithIntl(<OnboardingPage />, 'en');
    expect(screen.getByRole('heading', { name: 'wizard' })).toBeInTheDocument();
    unmount();

    renderWithIntl(<DashboardPage />, 'ar');
    expect(screen.getByRole('heading', { name: 'لوحة التحكم' })).toBeInTheDocument();
  });

  it('titles the onboarding page per locale', async () => {
    await expect(onboardingMetadata(params('ar'))).resolves.toEqual({
      title: 'ar:title · DocuBot',
    });
  });
});
