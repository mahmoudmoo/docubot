import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { isActive } from './nav-items';
import { PlaceholderPage } from './placeholder-page';

describe('PlaceholderPage', () => {
  it('shows the section title and an empty state in both languages', () => {
    const { unmount } = renderWithIntl(<PlaceholderPage namespace="kb" />, 'en');
    expect(screen.getByRole('heading', { level: 1, name: 'Knowledge base' })).toBeInTheDocument();
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
    unmount();

    renderWithIntl(<PlaceholderPage namespace="widget" />, 'ar');
    expect(screen.getByRole('heading', { level: 1, name: 'الأداة والتركيب' })).toBeInTheDocument();
  });
});

describe('isActive', () => {
  it('matches the section and its children, not look-alikes', () => {
    expect(isActive('/settings', '/settings')).toBe(true);
    expect(isActive('/settings/team', '/settings')).toBe(true);
    expect(isActive('/settings-old', '/settings')).toBe(false);
  });
});
