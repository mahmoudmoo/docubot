import { cn } from '@/lib/utils';

import type { LabelHTMLAttributes } from 'react';

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  // The control is associated through `htmlFor` (FormField) or by nesting.
  // eslint-disable-next-line jsx-a11y/label-has-associated-control -- generic primitive
  return <label className={cn('text-sm font-medium text-foreground', className)} {...props} />;
}
