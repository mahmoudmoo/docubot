import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { LanguageSwitcher } from './language-switcher';

const replace = vi.fn();
let search = '';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/dashboard/kb',
  useRouter: () => ({ replace }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    replace.mockClear();
    search = '';
  });

  it('shows the other language by its own name (English page -> العربية)', () => {
    renderWithIntl(<LanguageSwitcher />, 'en');
    const button = screen.getByRole('button', { name: 'العربية' });
    expect(button).toHaveAttribute('lang', 'ar');
  });

  it('shows English on an Arabic page', () => {
    renderWithIntl(<LanguageSwitcher />, 'ar');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en');
  });

  it('switches locale and keeps the current path', async () => {
    renderWithIntl(<LanguageSwitcher />, 'en');
    await userEvent.setup().click(screen.getByRole('button'));
    expect(replace).toHaveBeenCalledWith('/dashboard/kb', { locale: 'ar' });
  });

  it('keeps the query string too', async () => {
    search = 'status=failed';
    renderWithIntl(<LanguageSwitcher />, 'ar');
    await userEvent.setup().click(screen.getByRole('button'));
    expect(replace).toHaveBeenCalledWith('/dashboard/kb?status=failed', { locale: 'en' });
  });
});
