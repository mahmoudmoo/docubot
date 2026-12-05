import { cn } from '@/lib/utils';

import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Accessible name of the scroll region (required: keyboard users can focus and scroll it). */
  label: string;
}

/** Scrolls horizontally on small screens instead of squashing columns. */
export function Table({ className, label, children, ...props }: TableProps) {
  return (
    <div
      role="region"
      aria-label={label}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be keyboard reachable
      tabIndex={0}
      className="border-border focus-visible:ring-ring overflow-x-auto rounded-lg border focus-visible:ring-2 focus-visible:outline-none"
    >
      <table className={cn('w-full border-collapse text-start text-sm', className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function TableHeaderCell({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'bg-muted text-muted-foreground px-4 py-2.5 text-start text-xs font-semibold',
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-border border-t px-4 py-3 text-start', className)} {...props} />;
}
