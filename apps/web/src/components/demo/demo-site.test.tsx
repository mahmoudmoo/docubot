import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { DemoSite } from './demo-site';

const KEY = 'bot_ABCDEFGHijkl1234';

function widgetScript(container: HTMLElement): HTMLScriptElement | null {
  return container.ownerDocument.querySelector<HTMLScriptElement>('script[data-bot]');
}

describe('DemoSite', () => {
  it('renders the clinic site in English with the demo banner', () => {
    renderWithIntl(<DemoSite botKey={KEY} />, 'en');

    expect(screen.getByText('Smile Care')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Clinic' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Services', 'Prices', 'Branches', 'Contact']);
    expect(within(nav).getByRole('link', { name: 'Prices' })).toHaveAttribute('href', '#prices');
    expect(screen.getByText('DEMO WEBSITE · fictional clinic')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Gentle dental care in Maadi and Heliopolis' }),
    ).toBeInTheDocument();
    for (const title of ['Check-ups', 'Cleaning', 'Fillings & root canals']) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    }
    const banner = screen.getByRole('complementary', { name: 'About this demo' });
    expect(banner).toHaveTextContent(/conversations may be reviewed/);
    expect(within(banner).getByRole('link', { name: 'What is DocuBot?' })).toHaveAttribute(
      'href',
      '/en',
    );
    expect(within(banner).getByRole('link', { name: 'العربية' })).toHaveAttribute(
      'href',
      '/ar/demo',
    );
  });

  it('renders the clinic site in Arabic', () => {
    renderWithIntl(<DemoSite botKey={KEY} />, 'ar');

    expect(screen.getByText('سمايل كير')).toBeInTheDocument();
    expect(screen.getByText('موقع تجريبي · عيادة خيالية')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'العيادة' })).toHaveTextContent('الأسعار');
    expect(screen.getByRole('heading', { level: 3, name: 'الكشف' })).toBeInTheDocument();
    const banner = screen.getByRole('complementary', { name: 'عن العرض التجريبي' });
    expect(within(banner).getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en/demo',
    );
  });

  it('embeds the real widget with the install snippet attributes', () => {
    const { container } = renderWithIntl(<DemoSite botKey={KEY} />);

    const script = widgetScript(container);
    expect(script).not.toBeNull();
    expect(script).toHaveAttribute('src', '/widget.js');
    expect(script).toHaveAttribute('data-bot', KEY);
    expect(script).toHaveAttribute('async');
  });
});
