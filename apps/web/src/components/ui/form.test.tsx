import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { FormField } from './form-field';
import { Input, Select, Textarea } from './input';
import { Label } from './label';

describe('form controls', () => {
  it('Input accepts typing and forwards props', async () => {
    render(<Input aria-label="name" placeholder="Name" />);
    const input = screen.getByLabelText('name');
    await userEvent.setup().type(input, 'Sara');
    expect(input).toHaveValue('Sara');
  });

  it('Input can be disabled', () => {
    render(<Input aria-label="name" disabled />);
    expect(screen.getByLabelText('name')).toBeDisabled();
  });

  it('Textarea renders and takes input', async () => {
    render(<Textarea aria-label="msg" />);
    await userEvent.setup().type(screen.getByLabelText('msg'), 'hello');
    expect(screen.getByLabelText('msg')).toHaveValue('hello');
  });

  it('Select changes value with the keyboard', async () => {
    render(
      <Select aria-label="plan" defaultValue="a">
        <option value="a">A</option>
        <option value="b">B</option>
      </Select>,
    );
    await userEvent.setup().selectOptions(screen.getByLabelText('plan'), 'b');
    expect(screen.getByLabelText('plan')).toHaveValue('b');
  });

  it('Label associates with its control', () => {
    render(
      <>
        <Label htmlFor="x">Email</Label>
        <Input id="x" />
      </>,
    );
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });
});

describe('FormField', () => {
  it('links label, hint and control', () => {
    render(
      <FormField label="Name" hint="Shown publicly" required>
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText(/Name/);
    expect(input).toHaveAccessibleDescription('Shown publicly');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('shows the error as an alert, marks the control invalid and hides the hint', () => {
    render(
      <FormField label="Email" hint="We never share it" error="Invalid email">
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email');
    expect(input).toHaveAccessibleDescription('Invalid email');
    expect(screen.queryByText('We never share it')).not.toBeInTheDocument();
  });

  it('keeps an explicit id and renders no description without hint or error', () => {
    render(
      <FormField label="Name">
        <Input id="custom" />
      </FormField>,
    );
    expect(screen.getByLabelText('Name')).toHaveAttribute('id', 'custom');
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-describedby');
  });
});
