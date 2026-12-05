import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StepPills } from './step-pills';

const labels = ['Business', 'Documents', 'Bot', 'Install'];

describe('StepPills', () => {
  it('fills every pill up to the current step and marks it as current', () => {
    render(<StepPills labels={labels} current={2} label="Setup progress" />);

    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.dataset.reached)).toEqual(['true', 'true', 'false', 'false']);
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([
      null,
      'step',
      null,
      null,
    ]);
    expect(items[0]).toHaveTextContent('1 · Business');
    expect(screen.getByRole('list', { name: 'Setup progress' })).toBeInTheDocument();
  });
});
