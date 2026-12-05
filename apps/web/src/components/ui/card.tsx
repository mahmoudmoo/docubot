import { cn } from '@/lib/utils';

import type { HTMLAttributes } from 'react';

/** 14 px radius surface used for every panel in the dashboard. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('bg-background border-border rounded-lg border p-5 shadow-sm', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  // Content is supplied by the caller; the heading level is chosen with `role`-free h2 default.
  // eslint-disable-next-line jsx-a11y/heading-has-content -- children come from props
  return <h2 className={cn('mb-3 text-base font-semibold', className)} {...props} />;
}
