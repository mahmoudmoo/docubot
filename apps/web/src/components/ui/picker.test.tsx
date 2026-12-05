import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArrowRight } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { ColorSwatchPicker } from './color-swatch-picker';
import { DirectionalIcon } from './directional-icon';

const OPTIONS = [
  { value: '#4F46E5', label: 'Indigo' },
  { value: '#047857', label: 'Emerald' },
];

describe('ColorSwatchPicker', () => {
  it('exposes a labelled radio group with the selected colour checked', () => {
    render(
      <ColorSwatchPicker label="Colour" options={OPTIONS} value="#4F46E5" onChange={vi.fn()} />,
    );
    expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Indigo' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Emerald' })).not.toBeChecked();
  });

  it('reports a click', async () => {
    const onChange = vi.fn();
    render(
      <ColorSwatchPicker label="Colour" options={OPTIONS} value="#4F46E5" onChange={onChange} />,
    );
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Emerald' }));
    expect(onChange).toHaveBeenCalledWith('#047857');
  });

  it('moves with arrow keys', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <ColorSwatchPicker label="Colour" options={OPTIONS} value="#4F46E5" onChange={onChange} />,
    );
    screen.getByRole('radio', { name: 'Indigo' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('#047857');
  });
});

describe('DirectionalIcon', () => {
  it('is hidden from assistive technology', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('does not flip under dir="ltr" (en)', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />, 'en');
    expect(container.querySelector('svg')).not.toHaveClass('-scale-x-100');
  });

  it('flips under dir="rtl" (ar)', () => {
    const { container } = renderWithIntl(<DirectionalIcon icon={ArrowRight} />, 'ar');
    expect(container.querySelector('svg')).toHaveClass('-scale-x-100');
  });
});
