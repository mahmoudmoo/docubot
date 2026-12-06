import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { defaultBot } from '@/test/msw/bot-handlers';
import { renderWithIntl } from '@/test/render';

import { BotSettingsForm, type BotSettingsFormProps } from './bot-settings-form';
import { type BotValues, toValues } from './bot-values';
import { WidgetPreview } from './widget-preview';

/** The form next to its preview, wired the way the pages wire them. */
function Harness({
  variant = 'widget',
  errors,
  initial = toValues(defaultBot),
}: Partial<BotSettingsFormProps> & { initial?: BotValues }) {
  const [values, setValues] = useState(initial);
  return (
    <>
      <BotSettingsForm
        variant={variant}
        values={values}
        errors={errors}
        onChange={(patch) => {
          setValues((current) => ({ ...current, ...patch }));
        }}
      />
      <WidgetPreview
        name={values.name}
        welcomeMessage={values.welcomeMessage}
        color={values.color}
        suggestedQuestions={values.suggestedQuestions}
      />
    </>
  );
}

const preview = () => screen.getByRole('region', { name: 'Live preview' });

describe('BotSettingsForm', () => {
  it('updates the preview live for name, welcome message and colour', async () => {
    renderWithIntl(<Harness />);
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText(/Bot name/));
    await user.type(screen.getByLabelText(/Bot name/), 'Helper');
    expect(within(preview()).getByTestId('preview-header')).toHaveTextContent('Helper');

    await user.clear(screen.getByLabelText(/Welcome message/));
    await user.type(screen.getByLabelText(/Welcome message/), 'Hello{Enter}World');
    expect(within(preview()).getByTestId('preview-welcome')).toHaveTextContent('HelloWorld');
    expect(screen.getByLabelText(/Welcome message/)).toHaveValue('Hello\nWorld');

    await user.click(screen.getByRole('radio', { name: 'Teal' }));
    expect(within(preview()).getByTestId('preview-header')).toHaveStyle({
      backgroundColor: 'rgb(15, 118, 110)',
    });
  });

  it('moves between swatches with the arrow keys', async () => {
    renderWithIntl(<Harness />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: 'Indigo' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Teal' })).toBeChecked();
    expect(within(preview()).getByTestId('preview-header')).toHaveStyle({
      backgroundColor: 'rgb(15, 118, 110)',
    });
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Orange' })).toBeChecked();
  });

  it('accepts a custom hex and warns about unreadable colours', async () => {
    renderWithIntl(<Harness />);
    const user = userEvent.setup();
    const custom = screen.getByLabelText('Custom colour');

    await user.clear(custom);
    await user.type(custom, '#1E3A8A');
    expect(within(preview()).getByTestId('preview-header')).toHaveStyle({
      backgroundColor: 'rgb(30, 58, 138)',
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.clear(custom);
    await user.type(custom, '#FFFF00');
    expect(screen.getByRole('alert')).toHaveTextContent(/hard to read.*needs 4\.5:1/);
  });

  it('adds, edits and removes suggested questions up to the limit of four', async () => {
    renderWithIntl(<Harness initial={{ ...toValues(defaultBot), suggestedQuestions: [] }} />);
    const user = userEvent.setup();
    const add = screen.getByRole('button', { name: 'Add a question' });

    for (let n = 1; n <= 4; n += 1) {
      await user.click(add);
      await user.type(
        screen.getByLabelText(`Suggested question ${String(n)}`),
        `Question ${String(n)}`,
      );
    }
    expect(add).toBeDisabled();
    expect(within(preview()).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByLabelText('Suggested question 1')).toHaveAttribute('dir', 'auto');

    await user.click(screen.getByRole('button', { name: 'Remove suggested question 2' }));
    expect(add).toBeEnabled();
    expect(
      within(preview())
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Question 1', 'Question 3', 'Question 4']);
  });

  it('manages allowed domains: normalises, dedupes, rejects bad input, removes', async () => {
    renderWithIntl(<Harness />);
    const user = userEvent.setup();
    const input = screen.getByLabelText('Add a domain');

    await user.type(input, 'https://WWW.Other.example/path{Enter}');
    await user.type(input, '*.shop.example');
    await user.click(screen.getByRole('button', { name: 'Add domain' }));
    await user.type(input, 'smilecare.example{Enter}');
    const list = screen.getByRole('list', { name: 'Allowed domains list' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['smilecare.example', 'www.other.example', '*.shop.example']);

    await user.type(input, 'nope nope{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid domain');
    await user.clear(input);

    await user.click(screen.getByRole('button', { name: 'Remove www.other.example' }));
    expect(within(list).queryByText('www.other.example')).not.toBeInTheDocument();
  });

  it('shows the similarity threshold slider with its explanation', () => {
    renderWithIntl(<Harness />);
    const slider = screen.getByLabelText(/Answer strictness/);
    expect(slider).toHaveAttribute('min', '0.5');
    expect(slider).toHaveAttribute('max', '0.9');
    expect(screen.getByTestId('threshold-value')).toHaveTextContent('0.60');
    expect(screen.getByText(/Higher means stricter/)).toBeInTheDocument();

    // jsdom does not step range inputs with the keyboard, so dispatch the change itself.
    fireEvent.change(slider, { target: { value: '0.65' } });
    expect(screen.getByTestId('threshold-value')).toHaveTextContent('0.65');
  });

  it('hides allowed domains and the advanced block during onboarding', () => {
    renderWithIntl(<Harness variant="onboarding" />);
    expect(screen.queryByLabelText('Add a domain')).not.toBeInTheDocument();
    expect(screen.queryByText('Advanced')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Bot name/)).toBeInTheDocument();
  });

  it('shows translated errors from the last save attempt', () => {
    renderWithIntl(
      <Harness
        errors={{
          name: 'botNameTooShort',
          welcomeMessage: 'welcomeRequired',
          suggestedQuestions: 'tooManyQuestions',
          allowedDomains: 'tooManyDomains',
          similarityThreshold: 'thresholdRange',
          color: 'colorInvalid',
        }}
      />,
    );
    for (const text of [
      'Enter at least 2 characters.',
      'Write a welcome message.',
      'You can add up to 4 questions.',
      'You can add up to 10 domains.',
      'Choose a value between 0.5 and 0.9.',
      'Enter a colour like #1E3A8A.',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('is fully translated in Arabic', () => {
    renderWithIntl(<Harness />, 'ar');
    expect(screen.getByLabelText(/اسم البوت/)).toHaveValue('Smile Assistant');
    expect(screen.getByRole('radio', { name: 'نيلي' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'أضف سؤال' })).toBeInTheDocument();
  });
});
