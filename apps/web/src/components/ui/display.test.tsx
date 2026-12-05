import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Inbox } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import { Badge, type BadgeStatus } from './badge';
import { Card, CardTitle } from './card';
import { Chips } from './chips';
import { EmptyState } from './empty-state';
import { ErrorState } from './error-state';
import { Skeleton } from './skeleton';
import { Table, TableCell, TableHeaderCell } from './table';

describe('Badge', () => {
  it.each(['ready', 'processing', 'failed', 'answered', 'unanswered', 'negative'] as BadgeStatus[])(
    'renders the %s status',
    (status) => {
      render(<Badge status={status}>label</Badge>);
      expect(screen.getByText('label')).toBeInTheDocument();
    },
  );

  it('defaults to ready', () => {
    render(<Badge>x</Badge>);
    expect(screen.getByText('x')).toHaveClass('bg-success-soft');
  });
});

describe('Card', () => {
  it('renders a titled surface', () => {
    render(
      <Card>
        <CardTitle>Title</CardTitle>
        body
      </Card>,
    );
    expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });
});

describe('Table', () => {
  it('is a labelled, keyboard-focusable scroll region with column headers', () => {
    render(
      <Table label="Docs">
        <thead>
          <tr>
            <TableHeaderCell>Name</TableHeaderCell>
          </tr>
        </thead>
        <tbody>
          <tr>
            <TableCell>a.pdf</TableCell>
          </tr>
        </tbody>
      </Table>,
    );
    const region = screen.getByRole('region', { name: 'Docs' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toHaveClass('overflow-x-auto');
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('cell', { name: 'a.pdf' })).toBeInTheDocument();
  });
});

describe('Chips', () => {
  const options = [
    { value: 'all', label: 'All' },
    { value: 'failed', label: 'Failed' },
  ] as const;

  it('marks the active chip with aria-pressed and reports changes', async () => {
    const onChange = vi.fn();
    render(<Chips label="Filter" options={options} value="all" onChange={onChange} />);

    expect(screen.getByRole('group', { name: 'Filter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Failed' })).toHaveAttribute('aria-pressed', 'false');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Failed' }));
    expect(onChange).toHaveBeenCalledWith('failed');
  });

  it('can be driven with the keyboard', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Chips label="Filter" options={options} value="all" onChange={onChange} />);
    await user.tab();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('failed');
  });
});

describe('Skeleton', () => {
  it('is decorative', () => {
    const { container } = render(<Skeleton className="h-4" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('EmptyState', () => {
  it('renders title, description and action', () => {
    render(<EmptyState title="Nothing" description="Add one" action={<button>Add</button>} />);
    expect(screen.getByText('Nothing')).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('works with only a title', () => {
    render(<EmptyState title="Nothing" />);
    expect(screen.getByText('Nothing')).toBeInTheDocument();
    expect(Inbox).toBeDefined();
  });
});

describe('ErrorState', () => {
  it('is an alert with a working retry button', async () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Oops" description="Failed" retryLabel="Retry" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Oops');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('omits the retry button without a handler', () => {
    render(<ErrorState title="Oops" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
