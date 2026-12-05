import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from './page';

describe('HomePage', () => {
  it('renders the DocuBot heading and tagline', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'DocuBot' })).toBeInTheDocument();
    expect(screen.getByText(/answers from your documents/i)).toBeInTheDocument();
  });

  it('wraps content in a main landmark', () => {
    render(<HomePage />);

    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
