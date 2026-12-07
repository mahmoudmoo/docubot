import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { ChatMock } from './chat-mock';
import { Hero } from './hero';
import { HowItWorks } from './how-it-works';
import { GITHUB_URL, LandingFooter } from './landing-footer';
import { LandingHeader } from './landing-header';
import { UseCases } from './use-cases';

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    locale,
    children,
    ...rest
  }: {
    href: string;
    locale?: string;
    children: React.ReactNode;
  }) => (
    <a href={locale ? `/${locale}` : href} {...rest}>
      {children}
    </a>
  ),
}));

describe('LandingHeader', () => {
  it.each([
    ['en', 'العربية', 'ar', 'Live demo', 'Log in', 'Start free'],
    ['ar', 'English', 'en', 'جرّب الديمو', 'تسجيل الدخول', 'ابدأ مجانًا'],
  ] as const)(
    'links the switcher, demo, login and signup (%s)',
    (locale, switchName, target, demo, login, signup) => {
      renderWithIntl(<LandingHeader />, locale);
      const nav = within(screen.getByRole('navigation'));
      const switcher = nav.getByRole('link', { name: switchName });
      expect(switcher).toHaveAttribute('href', `/${target}`);
      expect(switcher).toHaveAttribute('lang', target);
      expect(nav.getByRole('link', { name: demo })).toHaveAttribute('href', `/${locale}/demo`);
      expect(nav.getByRole('link', { name: login })).toHaveAttribute('href', '/login');
      expect(nav.getByRole('link', { name: signup })).toHaveAttribute('href', '/signup');
    },
  );
});

describe('Hero', () => {
  it.each([
    ['en', 'Create your bot — free', 'Try it on a demo clinic'],
    ['ar', 'اعمل البوت بتاعك مجانًا', 'جرّب على عيادة تجريبية'],
  ] as const)('has a signup CTA and a prominent demo CTA (%s)', (locale, signup, demo) => {
    renderWithIntl(<Hero />, locale);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: signup })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: demo })).toHaveAttribute('href', `/${locale}/demo`);
  });
});

describe('ChatMock', () => {
  it('shows an Arabic and an English question, each answered with its source', () => {
    renderWithIntl(<ChatMock />, 'en');
    const figure = screen.getByRole('figure', { name: 'Example conversation' });
    expect(within(figure).getByText('Smile Assistant')).toBeInTheDocument();
    expect(within(figure).getByText('الكشف عندكم بكام؟')).toHaveAttribute('dir', 'rtl');
    expect(within(figure).getByText(/prices-2026\.pdf/)).toHaveTextContent('المصدر');
    expect(within(figure).getByText('Do you accept AXA insurance?')).toHaveAttribute('dir', 'ltr');
    expect(within(figure).getByText(/insurance-partners\.pdf/)).toHaveTextContent('Source');
  });
});

describe('HowItWorks', () => {
  it.each([
    [
      'en',
      'How it works',
      ['Upload your files', 'Customize and test', 'Paste one line on your site'],
    ],
    ['ar', 'بيشتغل إزاي', ['ارفع ملفاتك', 'خصّص وجرّب', 'حط سطر واحد في موقعك']],
  ] as const)('renders three steps (%s)', (locale, title, steps) => {
    renderWithIntl(<HowItWorks />, locale);
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    for (const step of steps) {
      expect(screen.getByRole('heading', { level: 3, name: step })).toBeInTheDocument();
    }
  });
});

describe('UseCases', () => {
  it.each([
    ['en', 'Clinics & labs'],
    ['ar', 'عيادات ومعامل'],
  ] as const)('renders the six use cases (%s)', (locale, first) => {
    renderWithIntl(<UseCases />, locale);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(6);
    expect(screen.getByRole('heading', { level: 3, name: first })).toBeInTheDocument();
  });
});

describe('LandingFooter', () => {
  it('credits the author and links to the repository safely', () => {
    renderWithIntl(<LandingFooter />, 'en');
    const link = screen.getByRole('link', { name: 'DocuBot source code on GitHub' });
    expect(link).toHaveAttribute('href', GITHUB_URL);
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
