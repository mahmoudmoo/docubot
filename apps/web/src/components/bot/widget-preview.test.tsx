import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { WidgetPreview } from './widget-preview';

describe('WidgetPreview', () => {
  const props = {
    name: 'Smile Assistant',
    welcomeMessage: 'Line one\nLine two',
    color: '#0F766E',
    suggestedQuestions: ['Opening hours?', '  ', 'Prices?'],
  };

  it('renders the panel like the widget: header colour, pre-line greeting, chips, footer', () => {
    renderWithIntl(<WidgetPreview {...props} />);

    const header = screen.getByTestId('preview-header');
    expect(header).toHaveTextContent('Smile Assistant');
    expect(header).toHaveStyle({ backgroundColor: 'rgb(15, 118, 110)' });
    expect(screen.getByTestId('preview-welcome')).toHaveClass('whitespace-pre-line');
    const lines = screen.getByTestId('preview-welcome').querySelectorAll('span');
    expect([...lines].map((line) => line.textContent)).toEqual(['Line one', 'Line two']);
    expect(lines[0]).toHaveAttribute('dir', 'auto');
    const chips = screen.getAllByRole('listitem');
    expect(chips.map((chip) => chip.textContent)).toEqual(['Opening hours?', 'Prices?']);
    expect(screen.getByText('Type your question…')).toBeInTheDocument();
    expect(screen.getByText('Powered by DocuBot')).toBeInTheDocument();
  });

  it('omits the chips when there are no questions and falls back to the default colour', () => {
    renderWithIntl(<WidgetPreview {...props} color="#12" suggestedQuestions={[]} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByTestId('preview-header')).toHaveStyle({
      backgroundColor: 'rgb(79, 70, 229)',
    });
  });

  it('is labelled in Arabic', () => {
    renderWithIntl(<WidgetPreview {...props} />, 'ar');
    expect(screen.getByRole('region', { name: 'معاينة مباشرة' })).toBeInTheDocument();
    expect(screen.getByText('مدعوم من DocuBot')).toBeInTheDocument();
  });
});
