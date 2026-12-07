import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import CatchAll from './[...rest]/page';
import NotFound from './not-found';
import HomePage from './page';

vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button>switch</button>,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('HomePage', () => {
  it('renders the DocuBot heading and tagline in English', () => {
    renderWithIntl(<HomePage />, 'en');
    expect(screen.getByRole('heading', { level: 1, name: 'DocuBot' })).toBeInTheDocument();
    expect(screen.getByText(/answers from your documents/i)).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('renders the tagline in Arabic', () => {
    renderWithIntl(<HomePage />, 'ar');
    expect(screen.getByText(/يجيب من مستنداتك/)).toBeInTheDocument();
  });

  it.each([
    ['en', 'Live demo'],
    ['ar', 'جرّب العرض الحي'],
  ] as const)('links to the live demo (%s)', (locale, name) => {
    renderWithIntl(<HomePage />, locale);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', `/${locale}/demo`);
  });

  it('offers the language switcher', () => {
    renderWithIntl(<HomePage />);
    expect(screen.getByRole('button', { name: 'switch' })).toBeInTheDocument();
  });
});

describe('NotFound', () => {
  it.each([
    ['en', 'Page not found'],
    ['ar', 'الصفحة غير موجودة'],
  ] as const)('is localized (%s)', (locale, title) => {
    renderWithIntl(<NotFound />, locale);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  });
});

describe('catch-all route', () => {
  it('triggers the localized 404', () => {
    expect(() => {
      CatchAll();
    }).toThrow('NEXT_NOT_FOUND');
  });
});
