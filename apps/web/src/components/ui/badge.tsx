import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

import type { HTMLAttributes } from 'react';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      status: {
        ready: 'bg-success-soft text-success',
        processing: 'bg-primary-soft text-primary-hover',
        failed: 'bg-red-100 text-red-800',
        answered: 'bg-success-soft text-success',
        unanswered: 'bg-warning-soft text-warning',
        negative: 'bg-rose-100 text-rose-800',
      },
    },
    defaultVariants: { status: 'ready' },
  },
);

export type BadgeStatus = NonNullable<VariantProps<typeof badgeVariants>['status']>;

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, status, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ status }), className)} {...props} />;
}
