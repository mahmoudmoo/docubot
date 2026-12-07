import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import Dashboard from './dashboard/page';
import Settings from './settings/page';

describe('placeholder routes', () => {
  it.each([
    [Dashboard, 'Dashboard'],
    [Settings, 'Settings'],
  ])('%o renders its heading', (Page, heading) => {
    renderWithIntl(<Page />);

    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });
});
