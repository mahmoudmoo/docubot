import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import Settings from './settings/page';

describe('placeholder routes', () => {
  it('renders the settings heading', () => {
    renderWithIntl(<Settings />);

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });
});
