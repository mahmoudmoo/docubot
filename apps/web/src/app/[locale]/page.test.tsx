import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import CatchAll from './[...rest]/page';
import NotFound from './not-found';
import HomePage, { generateMetadata, generateStaticParams } from './page';

import type { ReactElement } from 'react';

const setRequestLocale = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', async () => {
  const messages = { en: (await import('../../../messages/en.json')).default };
  return {
    setRequestLocale,
    getTranslations: () =>
      Promise.resolve((key: 'title' | 'description') =>
        key === 'title' ? messages.en.landing.meta.title : messages.en.landing.meta.description,
      ),
  };
});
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
    <a href={locale ? `/${locale}${href === '/' ? '' : href}` : href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

async function renderPage(locale: 'en' | 'ar') {
  const element = (await HomePage({ params: Promise.resolve({ locale }) })) as ReactElement;
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe('HomePage', () => {
  it('renders every section in English with one H1', async () => {
    await renderPage('en');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Turn your documents into a support assistant that answers customers 24/7.',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'How it works' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Built for businesses with repeated questions',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'DocuBot — a portfolio project by Mahmoud Ashraf',
    );
    expect(setRequestLocale).toHaveBeenCalledWith('en');
  });

  it('renders the Arabic copy', async () => {
    await renderPage('ar');
    expect(screen.getByRole('heading', { level: 2, name: 'بيشتغل إزاي' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toHaveTextContent('مشروع ضمن أعمال محمود أشرف');
  });

  it('404s for a locale outside the allow-list', async () => {
    await expect(HomePage({ params: Promise.resolve({ locale: 'fr' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});

describe('generateStaticParams', () => {
  it('pre-renders the landing page for every locale', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'ar' }, { locale: 'en' }]);
  });
});

describe('generateMetadata', () => {
  it('sets title, description, canonical, hreflang alternates and Open Graph', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'en' }) });
    expect(metadata.title).toEqual({ absolute: en.landing.meta.title });
    expect(metadata.description).toBe(en.landing.meta.description);
    expect(metadata.alternates?.canonical).toMatch(/\/en$/);
    expect(Object.keys(metadata.alternates?.languages ?? {})).toEqual(['ar', 'en', 'x-default']);
    expect(metadata.openGraph).toMatchObject({ locale: 'en_US', alternateLocale: ['ar_EG'] });
  });

  it('returns nothing for an unknown locale', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).resolves.toEqual(
      {},
    );
  });
});

describe('NotFound', () => {
  it.each([
    ['en', 'Page not found'],
    ['ar', 'الصفحة غير موجودة'],
  ] as const)('is localized (%s)', (locale, title) => {
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en}>
        <NotFound />
      </NextIntlClientProvider>,
    );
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
