import { TriangleAlert } from 'lucide-react';

import { Button } from './button';

export interface ErrorStateProps {
  title: string;
  description?: string;
  /** Label of the retry button; the button is only shown when `onRetry` is given too. */
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({ title, description, retryLabel, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-6 py-10 text-center"
    >
      <TriangleAlert className="text-danger size-8" aria-hidden="true" />
      <p className="font-semibold">{title}</p>
      {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
      {onRetry && retryLabel ? (
        <Button variant="ghost" className="mt-2" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
